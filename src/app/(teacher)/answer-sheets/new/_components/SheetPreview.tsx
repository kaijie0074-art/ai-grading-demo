'use client'

/**
 * 右侧实时预览面板：按 A4 等比缩小渲染答题卡，仅供配置参考。
 * 展示型组件，cfg / previewQr 由父组件传入。
 */

import AnswerSheet from '@/components/answer-sheet/AnswerSheet'
import { type AnswerSheetConfig } from '@/lib/answer-sheet'

export function SheetPreview({ cfg, previewQr }: { cfg: AnswerSheetConfig; previewQr: string | null }) {
  return (
    <div className="lg:sticky lg:top-4 self-start">
      <div className="bg-white border border-n-200 rounded p-3">
        <div className="text-[11.5px] text-n-500 mb-2">实时预览（按 A4 等比缩小，仅供配置参考）</div>
        <div className="bg-n-100 p-2 overflow-auto" style={{ maxHeight: 'calc(100vh - 160px)' }}>
          <div
            className="origin-top-left"
            style={{
              transform: 'scale(0.55)',
              transformOrigin: 'top left',
              width: 'calc(210mm * 0.55)',
              height: 'calc(297mm * 0.55)',
            }}
          >
            <div style={{ width: '210mm' }}>
              <AnswerSheet
                config={cfg}
                templateId="sheet_v1_preview"
                qrDataUrl={previewQr}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
