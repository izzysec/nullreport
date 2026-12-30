import { createContext, useContext, useState } from 'react'

const ReportTitleContext = createContext()

export function ReportTitleProvider({ children }) {
  const [reportTitle, setReportTitle] = useState(null)
  return (
    <ReportTitleContext.Provider value={{ reportTitle, setReportTitle }}>
      {children}
    </ReportTitleContext.Provider>
  )
}

export function useReportTitle() {
  return useContext(ReportTitleContext)
}
