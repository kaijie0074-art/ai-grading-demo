'use client'

/**
 * 详情页头部信息块与各阶段提示面板：文件信息卡、文档图片预览、上传/解析中/生成中状态面板。
 * 均为纯展示型组件，state 与回调由 page.tsx 通过 props 传入。
 */

import { Loader2 } from 'lucide-react'
import { ExamImportData } from './shared'

export function FileInfoCard({ data }: { data: ExamImportData }) {
  return (
    <div className="bg-white border rounded-xl p-5 mb-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        <div><span className="text-n-500">科目：</span>{data.subject || '-'}</div>
        <div><span className="text-n-500">年级：</span>{data.grade || '-'}</div>
        <div><span className="text-n-500">班级：</span>{data.class_name || '-'}</div>
        <div><span className="text-n-500">文件类型：</span>{data.file_type.toUpperCase()}</div>
      </div>
      {data.note && (
        <div className="mt-2 text-sm"><span className="text-n-500">备注：</span>{data.note}</div>
      )}
      {data.error_message && (
        <div className="mt-2 text-sm text-danger bg-danger-soft px-3 py-2 rounded">{data.error_message}</div>
      )}
    </div>
  )
}

interface ImagesPreviewProps {
  data: ExamImportData
  showImages: boolean
  onToggle: () => void
}

export function ImagesPreview({ data, showImages, onToggle }: ImagesPreviewProps) {
  if (!data.images_html || data.images_html.trim().length === 0) return null
  return (
    <div className="bg-white border rounded-xl mb-6">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-n-50 transition-colors"
      >
        <span className="text-sm font-medium text-n-700">
          文档图片预览
          {data.images_dir && <span className="text-xs text-n-400 ml-2">({data.images_dir})</span>}
        </span>
        <span className="text-xs text-n-400">{showImages ? '收起' : '展开'}</span>
      </button>
      {showImages && (
        <div className="px-5 pb-4 border-t">
          <div
            className="mt-3 text-sm text-n-800 leading-relaxed"
            style={{ wordBreak: 'break-word' }}
            dangerouslySetInnerHTML={{
              __html: data.images_html
                .replace(/<img([^>]+)src="data:image\/x-wmf[^"]*"([^>]*)>/gi, '<span class="inline-block text-xs text-n-400 bg-n-100 px-1.5 py-0.5 rounded my-1">[WMF图片]</span>')
                .replace(/<img /gi, '<img style="max-width:100%;height:auto;margin:8px 0;border-radius:4px;" ')
            }}
          />
        </div>
      )}
    </div>
  )
}

interface UploadedPanelProps {
  data: ExamImportData
  actionLoading: boolean
  onParse: () => void
  onInferEquations: () => void
}

export function UploadedPanel({ data, actionLoading, onParse, onInferEquations }: UploadedPanelProps) {
  return (
    <div className="bg-white border rounded-xl p-8 text-center">
      {data.status === 'parse_failed' ? (
        <div className="mb-4 text-danger">解析失败{data.error_message ? `：${data.error_message}` : ''}</div>
      ) : (
        <div className="mb-4 text-n-600">文件已上传，点击下方按钮开始 AI 解析</div>
      )}
      <div className="flex items-center justify-center gap-3">
        <button
          onClick={onParse}
          disabled={actionLoading}
          className="px-6 py-2.5 bg-teacher text-white rounded-lg hover:bg-teacher-fg disabled:opacity-50 transition-colors font-medium inline-flex items-center gap-2"
        >
          {actionLoading ? (
            <><Loader2 size={14} className="animate-spin" /> 解析中（约 1-2 分钟）...</>
          ) : '开始解析'}
        </button>
        {data.raw_text && data.raw_text.includes('[公式') && (
          <button
            onClick={onInferEquations}
            disabled={actionLoading}
            className="px-6 py-2.5 bg-warning text-white rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors font-medium inline-flex items-center gap-2"
          >
            {actionLoading ? (
              <><Loader2 size={14} className="animate-spin" /> 推断中（约 30-60 秒）...</>
            ) : 'AI 推断公式'}
          </button>
        )}
      </div>
      {data.raw_text && data.raw_text.includes('[公式') && (
        <div className="mt-3 text-xs text-warning">
          检测到文档中包含 MathType 公式（已转为占位符）。建议先点击"AI 推断公式"补全公式内容，再进行解析。
        </div>
      )}
    </div>
  )
}

export function StatusPanel({ text }: { text: string }) {
  return (
    <div className="bg-white border rounded-xl p-8 text-center">
      <div className="animate-spin inline-block w-8 h-8 border-4 border-teacher border-t-transparent rounded-full mb-4"></div>
      <div className="text-n-600">{text}</div>
    </div>
  )
}
