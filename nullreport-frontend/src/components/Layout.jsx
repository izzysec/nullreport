function Layout({ children }) {
  return (
    <div className="min-h-screen bg-bg">
      <main className="pt-24 px-12 pb-12 max-w-[1600px] mx-auto">
        {children}
      </main>
    </div>
  )
}

export default Layout
