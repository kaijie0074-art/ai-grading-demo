/** 不依赖第三方包读取 PNG / JPEG / GIF 像素尺寸。
 *  用于判断 docx 解出的图片是"几何示意图"还是"装饰 banner"。 */
import fs from 'fs'

export interface ImageSize {
  width: number
  height: number
}

/** 同步读取本地 PNG/JPEG/GIF 文件的 width × height。读不出来返回 null。 */
export function getImageSize(filepath: string): ImageSize | null {
  try {
    const fd = fs.openSync(filepath, 'r')
    const buf = Buffer.alloc(64 * 1024)
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    if (bytesRead < 16) return null

    // PNG: \x89PNG\r\n\x1a\n + IHDR chunk
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      }
    }
    // JPEG: \xFF\xD8 SOI marker，扫 SOF (Start Of Frame) 段
    if (buf[0] === 0xFF && buf[1] === 0xD8) {
      let i = 2
      while (i < bytesRead - 9) {
        if (buf[i] !== 0xFF) break
        const marker = buf[i + 1]
        // SOF markers (Baseline + Progressive): 0xC0, 0xC1, 0xC2, 0xC3
        if (marker >= 0xC0 && marker <= 0xC3) {
          return {
            height: buf.readUInt16BE(i + 5),
            width: buf.readUInt16BE(i + 7),
          }
        }
        // 跳过 RST (0xD0-0xD7) 和 SOI 等无 length 段
        if (marker >= 0xD0 && marker <= 0xD9) {
          i += 2
          continue
        }
        const segLen = buf.readUInt16BE(i + 2)
        i += 2 + segLen
      }
    }
    // GIF: GIF87a / GIF89a
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
      return {
        width: buf.readUInt16LE(6),
        height: buf.readUInt16LE(8),
      }
    }
    return null
  } catch {
    return null
  }
}

/** 判断是否是"装饰 banner"：宽高比极端（> 5 或 < 0.2）或者极小（任一边 < 50px）。
 *  - 几何示意图常出现"3 个图并排"，宽高比可达 3-4，因此阈值不能定太严
 *  - 真正的 banner（如"新考向"标题横幅）宽高比通常 ≥ 5
 *  - AI 上下文判断会处理 ratio < 5 但内容是装饰的情况（在 prompt 里约束） */
export function isDecorativeBanner(size: ImageSize | null): boolean {
  if (!size || size.width <= 0 || size.height <= 0) return false
  const ratio = size.width / size.height
  if (ratio > 5 || ratio < 1 / 5) return true
  if (size.width < 50 || size.height < 50) return true
  return false
}
