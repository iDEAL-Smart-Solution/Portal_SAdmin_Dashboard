import { useState } from 'react'
import axiosInstance from '../../lib/axios'

export default function ParentStudentLinkManagement() {
  const [parentUin, setParentUin] = useState('')
  const [studentUin, setStudentUin] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState('')

  const linkStudent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    setIsSaving(true)
    try {
      const response = await axiosInstance.post('/Parent/link-student', {
        parentUin: parentUin.trim(),
        studentUin: studentUin.trim(),
      })
      setMessage(response.data.message || 'Student linked successfully.')
      setParentUin('')
      setStudentUin('')
    } catch (error: any) {
      setMessage(error.response?.data?.message || 'Could not link the student. Check both UINs and try again.')
    } finally {
      setIsSaving(false)
    }
  }

  return <section className="mx-auto max-w-2xl space-y-6">
    <div>
      <h2 className="text-xl font-semibold text-text-primary">Verify parent and link student</h2>
      <p className="mt-1 text-sm text-text-secondary">Confirm the parent’s identity before linking. A student can only be linked to one parent account.</p>
    </div>
    <form onSubmit={linkStudent} className="space-y-4 rounded-xl border border-neutral-200 bg-background-primary p-6 shadow-soft">
      <label className="block space-y-1"><span className="text-sm font-medium">Parent account UIN</span><input required value={parentUin} onChange={(event) => setParentUin(event.target.value)} className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2" placeholder="PAR-…" /></label>
      <label className="block space-y-1"><span className="text-sm font-medium">Student UIN</span><input required value={studentUin} onChange={(event) => setStudentUin(event.target.value)} className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2" placeholder="Student UIN" /></label>
      <button disabled={isSaving} className="rounded-md bg-primary-600 px-4 py-2 font-medium text-white disabled:opacity-60">{isSaving ? 'Linking…' : 'Confirm and link'}</button>
      {message && <p role="status" className="text-sm text-text-secondary">{message}</p>}
    </form>
  </section>
}
