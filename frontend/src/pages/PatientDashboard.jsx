import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuthStore } from '../store/useAuthStore'
import api from '../services/api'
import { FileText, Upload, X, Download, Trash2 } from 'lucide-react'
import { Page, PageHead, Panel, PanelLink, Empty, LevelBadge, inputClass } from '../components/House'

export default function PatientDashboard() {
  const { user } = useAuthStore()
  const [appointments, setAppointments] = useState([])
  const [assessments, setAssessments] = useState([])
  const [documents, setDocuments] = useState([])
  const [recentArticles, setRecentArticles] = useState([])

  // Document Upload State
  const [uploadTitle, setUploadTitle] = useState('')
  const [docType, setDocType] = useState('lab_report')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState('')
  const [uploadError, setUploadError] = useState('')

  const fileInputRef = useRef(null)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const [appRes, aiRes, docRes, artRes] = await Promise.all([
        api.get('/appointments/'),
        api.get('/ai/history/'),
        api.get('/documents/'),
        api.get('/community/articles/')
      ])
      setAppointments(appRes.data)
      setAssessments(aiRes.data)
      setDocuments(docRes.data)
      setRecentArticles(artRes.data.slice(0, 3))
    } catch (err) {
      console.error(err)
    }
  }

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0]
    if (!selected) return

    setFile(selected)
    setUploadError('')
    setUploadSuccess('')

    // Auto-fill title if empty
    if (!uploadTitle.trim()) {
      const cleanName = selected.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
      setUploadTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1))
    }
  }

  const clearSelectedFile = () => {
    setFile(null)
    setUploadTitle('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleUploadDoc = async (e) => {
    e.preventDefault()
    if (!file) {
      setUploadError('Please select a file to upload.')
      return
    }

    setUploading(true)
    setUploadError('')
    setUploadSuccess('')

    const titleToUse = uploadTitle.trim() || file.name.replace(/\.[^/.]+$/, '')

    const formData = new FormData()
    formData.append('title', titleToUse)
    formData.append('file', file)
    formData.append('document_type', docType)

    try {
      const res = await api.post('/documents/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      setUploadSuccess('Saved to your records.')
      clearSelectedFile()
      // Prepend to documents list
      setDocuments(prev => [res.data, ...prev])
      setTimeout(() => setUploadSuccess(''), 4000)
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Failed to upload document. Please check file format.')
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteDoc = async (id) => {
    if (!window.confirm('Delete this record? This cannot be undone.')) return
    try {
      await api.delete(`/documents/${id}/`)
      setDocuments(prev => prev.filter(d => d.id !== id))
    } catch (err) {
      alert('Could not delete document.')
    }
  }

  const getDocUrl = (d) => {
    let url = d.document_url || d.file
    if (!url) return '#'
    if (typeof url === 'string') {
      url = url.replace(/^https?:\/\/(127\.0\.0\.1|localhost):8000/, '')
      if (!url.startsWith('http') && !url.startsWith('/')) {
        url = '/' + url
      }
      return url
    }
    return '#'
  }

  const formatFileSize = (d) => {
    if (d.file_size) return d.file_size
    return 'Private file'
  }

  return (
    <Page>
      <PageHead
        label="Your Vigil"
        title={`Welcome back, ${user?.first_name || ''}.`}
        lede="Your symptom checks, appointments and health records, in one place."
      >
        <Link to="/ai-assessment" className="bc-btn bc-btn-ink">New symptom check <span className="a" aria-hidden="true">→</span></Link>
        <Link to="/doctors" className="bc-btn bc-btn-line">Find a doctor</Link>
      </PageHead>

      <div className="grid gap-6 lg:grid-cols-3 items-start">
        <Panel label="Appointments" title="Coming up" action={<PanelLink to="/appointments">All</PanelLink>}>
          {appointments.length === 0 ? (
            <Empty>No appointments booked yet.</Empty>
          ) : (
            <ul className="divide-y divide-[color:var(--line)] list-none p-0">
              {appointments.slice(0, 3).map((app) => (
                <li key={app.id} className="py-3 flex items-start justify-between gap-3 text-[14px]">
                  <span>
                    <b className="font-semibold block">Dr. {app.doctor_name}</b>
                    <span className="text-slate-500 text-[13px]">{app.date} · {String(app.start_time || '').slice(0, 5)}</span>
                  </span>
                  <span className="bc-label !text-[10px] capitalize mt-1">{app.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel label="Symptom checks" title="Your recent checks" action={<PanelLink to="/ai-assessment">New</PanelLink>}>
          {assessments.length === 0 ? (
            <Empty>No symptom checks yet.</Empty>
          ) : (
            <ul className="divide-y divide-[color:var(--line)] list-none p-0">
              {assessments.slice(0, 3).map((ass) => (
                <li key={ass.id} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <LevelBadge severity={ass.severity} />
                    <span className="text-[12px] text-slate-500">{(ass.created_at || '').slice(0, 10)}</span>
                  </div>
                  <p className="text-[13.5px] text-slate-700 line-clamp-2">{ass.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel label="Health records" title="Your files">
          {uploadSuccess && <p role="status" className="text-[13px] text-purple-800 bg-purple-50 border border-purple-200 rounded-md px-3 py-2">{uploadSuccess}</p>}
          {uploadError && <p role="alert" className="text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{uploadError}</p>}

          <form onSubmit={handleUploadDoc} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[12.5px] font-semibold text-slate-700">Name (optional)</span>
              <input type="text" placeholder="e.g. Blood test, March" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} className={inputClass} />
            </label>
            <label className="block space-y-1">
              <span className="text-[12.5px] font-semibold text-slate-700">Kind of record</span>
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className={inputClass}>
                <option value="lab_report">Lab result (blood, urine, biopsy)</option>
                <option value="prescription">Prescription</option>
                <option value="scan">Scan (X-ray, MRI, CT)</option>
                <option value="other">Other health document</option>
              </select>
            </label>
            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt" className="hidden" id="patient-doc-input" />
            {!file ? (
              <label htmlFor="patient-doc-input" className="flex flex-col items-center justify-center gap-1 p-4 border border-dashed border-slate-400 hover:border-slate-900 rounded-md cursor-pointer text-center">
                <Upload className="w-5 h-5 text-slate-700" aria-hidden="true" />
                <span className="text-[13.5px] font-semibold">Choose a file</span>
                <span className="text-[12px] text-slate-500">PDF, photo or document, up to 25 MB</span>
              </label>
            ) : (
              <div className="flex items-center justify-between gap-2 p-3 border border-slate-300 rounded-md">
                <span className="min-w-0">
                  <b className="block text-[13.5px] font-semibold truncate">{file.name}</b>
                  <span className="text-[12px] text-slate-500">{(file.size / 1024).toFixed(1)} KB</span>
                </span>
                <button type="button" onClick={clearSelectedFile} aria-label="Remove file" className="p-1 text-slate-500 hover:text-rose-600"><X className="w-4 h-4" /></button>
              </div>
            )}
            <button type="submit" disabled={uploading || !file} className="bc-btn bc-btn-ink w-full justify-center disabled:opacity-50">
              {uploading ? 'Saving…' : 'Save record'}
            </button>
            <p className="text-[12px] text-slate-500">Your files open only through private links that expire.</p>
          </form>

          <ul className="divide-y divide-[color:var(--line)] list-none p-0 max-h-56 overflow-y-auto">
            {documents.length === 0 ? (
              <li><Empty>No records saved yet.</Empty></li>
            ) : documents.map((d) => (
              <li key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-[13.5px]">
                <span className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <b className="block font-semibold truncate">{d.title}</b>
                    <span className="text-[11.5px] text-slate-500">{d.document_type?.replace('_', ' ')} · {formatFileSize(d)}</span>
                  </span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <a href={getDocUrl(d)} target="_blank" rel="noreferrer" title="Open" className="p-1.5 text-slate-700 hover:text-rose-600"><Download className="w-4 h-4" /></a>
                  <button onClick={() => handleDeleteDoc(d.id)} title="Delete" aria-label={`Delete ${d.title}`} className="p-1.5 text-slate-500 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {recentArticles.length > 0 && (
        <Panel label="From Vigil doctors" title="Worth reading" action={<PanelLink to="/community">All articles</PanelLink>}>
          <div className="grid gap-0 md:grid-cols-3">
            {recentArticles.map((art) => (
              <Link key={art.id} to="/community" className="bc-hall !py-4 group">
                <span className="bc-label !text-[10px]">{art.category.replace('_', ' ')}</span>
                <h3 className="bc-serif text-[1.2rem] group-hover:text-rose-600 line-clamp-2">{art.title}</h3>
                <p className="text-[13px] text-slate-600 line-clamp-2">{art.summary}</p>
                <span className="text-[12px] text-slate-500">Dr. {art.author_name} · {art.read_time}</span>
              </Link>
            ))}
          </div>
        </Panel>
      )}
    </Page>
  )
}
