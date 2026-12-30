export async function uploadImage(reportId, file) {
  const formData = new FormData()
  formData.append('file', file)

  const res = await fetch(`/api/uploads/${reportId}`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'Upload failed')
  }

  return res.json()
}
