'use client'

/**
 * 客观题作业页：入口容器。负责作业 / 班级列表的数据获取与顶层操作，
 * 列表展示拆到 HomeworkList，创建作业弹窗（含选题抽屉）拆到 CreateHomeworkModal。
 * 原单文件 952 行，按主题拆分到 _components/ 下。
 */

import { useState } from 'react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm } from '@/components/ui'
import type { ObjectiveHomework, ClassItem } from './_components/shared'
import { HomeworkList } from './_components/HomeworkList'
import { CreateHomeworkModal } from './_components/CreateHomeworkModal'

export default function ObjectiveHomeworksPage() {
  const toast = useToast()
  const confirm = useConfirm()
  const { data: homeworks = [], loading, refetch } = useApi<ObjectiveHomework[]>('/api/objective-homeworks')
  const { data: classes = [] } = useApi<ClassItem[]>('/api/classes')
  const [showModal, setShowModal] = useState(false)
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const handleDelete = async (id: number) => {
    if (!(await confirm({ message: '确定删除这份作业？', danger: true }))) return
    try {
      await apiSend(`/api/objective-homeworks/${id}`, 'DELETE')
      refetch()
    } catch (err) {
      toast(errorMessage(err, '删除失败'), 'error')
    }
  }

  const copyLink = (id: number) => {
    const url = `${window.location.origin}/s/homework/${id}`
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    })
  }

  const handleDuplicate = async (id: number) => {
    try {
      await apiSend(`/api/objective-homeworks/${id}/duplicate`, 'POST')
      refetch()
    } catch (err) { toast(errorMessage(err, '复制失败'), 'error') }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">客观题作业</h1>
        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2 bg-teacher text-white rounded-lg hover:bg-teacher-fg"
        >
          创建作业
        </button>
      </div>

      <HomeworkList
        homeworks={homeworks}
        loading={loading}
        copiedId={copiedId}
        onCopyLink={copyLink}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onCreate={() => setShowModal(true)}
      />

      {showModal && (
        <CreateHomeworkModal
          classes={classes}
          onClose={() => setShowModal(false)}
          onCreated={() => {
            setShowModal(false)
            refetch()
          }}
        />
      )}
    </div>
  )
}
