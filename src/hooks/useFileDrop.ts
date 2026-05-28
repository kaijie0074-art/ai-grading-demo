'use client'

/**
 * 文件拖拽上传 hook。
 *
 * 把返回的 `dropHandlers` 摊到任意容器元素上，该容器即可接收拖入的文件——
 * 既支持从访达 / 桌面拖，也支持从微信等聊天窗口直接把文件拖进来。
 * `dragging` 用于做拖拽高亮反馈。
 *
 * - `onFiles` 收到拖入的文件数组；单文件场景取 `files[0]` 即可。
 * - `disabled` 为 true 时忽略拖放（例如解析进行中）。
 */
import { useCallback, useRef, useState } from 'react'

interface DropHandlers {
  onDragOver: (e: React.DragEvent) => void
  onDragEnter: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
}

export function useFileDrop(
  onFiles: (files: File[]) => void,
  disabled = false,
): { dragging: boolean; dropHandlers: DropHandlers } {
  const [dragging, setDragging] = useState(false)
  // 进入子元素时 dragenter/dragleave 会成对触发，用深度计数避免高亮闪烁
  const depth = useRef(0)

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
  }, [])

  const onDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      if (disabled) return
      depth.current += 1
      if (Array.from(e.dataTransfer.types || []).includes('Files')) setDragging(true)
    },
    [disabled],
  )

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    depth.current -= 1
    if (depth.current <= 0) {
      depth.current = 0
      setDragging(false)
    }
  }, [])

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setDragging(false)
      if (disabled) return
      const dt = e.dataTransfer
      let files: File[] = []
      if (dt.files && dt.files.length > 0) {
        files = Array.from(dt.files)
      } else if (dt.items && dt.items.length > 0) {
        // 部分来源（含某些聊天软件）走 items 通道
        files = Array.from(dt.items)
          .filter(it => it.kind === 'file')
          .map(it => it.getAsFile())
          .filter((f): f is File => f != null)
      }
      if (files.length > 0) onFiles(files)
    },
    [onFiles, disabled],
  )

  return { dragging, dropHandlers: { onDragOver, onDragEnter, onDragLeave, onDrop } }
}
