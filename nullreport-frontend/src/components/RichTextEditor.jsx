import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useEditor, EditorContent } from '@tiptap/react'
import { useModalAnimation } from '../hooks/useModalAnimation'
import { uploadImage } from '../services/uploads'
import Button from './ui/Button'
import Tooltip from './ui/Tooltip'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { ResizableImage } from '../extensions/ResizableImage'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Underline } from '@tiptap/extension-underline'
import { TextAlign } from '@tiptap/extension-text-align'
import { Link } from '@tiptap/extension-link'
import { TextStyle } from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import { Highlight } from '@tiptap/extension-highlight'
import { common, createLowlight } from 'lowlight'

const lowlight = createLowlight(common)

const PRESET_COLORS = [
  '#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6',
  '#8B5CF6', '#EC4899', '#6B7280', '#000000', '#FFFFFF',
]

const headingOptions = [
  { label: 'Paragraph', shortLabel: 'P', level: null, size: 'text-sm' },
  { label: 'Heading 1', shortLabel: 'H1', level: 1, size: 'text-base font-bold' },
  { label: 'Heading 2', shortLabel: 'H2', level: 2, size: 'text-[15px] font-bold' },
  { label: 'Heading 3', shortLabel: 'H3', level: 3, size: 'text-sm font-semibold' },
  { label: 'Heading 4', shortLabel: 'H4', level: 4, size: 'text-[13px] font-semibold' },
  { label: 'Heading 5', shortLabel: 'H5', level: 5, size: 'text-xs font-semibold' },
  { label: 'Heading 6', shortLabel: 'H6', level: 6, size: 'text-xs font-medium' },
]

function RichTextEditor({ content, onChange, placeholder = 'Start writing...', onGenerate, isGenerating, label, editable = true, showShortcuts = true, reportId, onImageUploaded, editorBg = 'bg-surface' }) {
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [preGenerateContent, setPreGenerateContent] = useState(null)
  const [headingDropdownOpen, setHeadingDropdownOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [textColorOpen, setTextColorOpen] = useState(false)
  const [highlightColorOpen, setHighlightColorOpen] = useState(false)
  const [showGenerateMenu, setShowGenerateMenu] = useState(false)
  const [, setTick] = useState(0)
  const reportIdRef = useRef(reportId)
  useEffect(() => { reportIdRef.current = reportId }, [reportId])
  const editorRef = useRef(null)
  const uploadingRef = useRef(new Set())
  const onImageUploadedRef = useRef(onImageUploaded)
  useEffect(() => { onImageUploadedRef.current = onImageUploaded }, [onImageUploaded])
  const isLocalUpdate = useRef(false)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false, // We use CodeBlockLowlight instead
      }),
      Placeholder.configure({
        placeholder,
      }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Link.configure({
        openOnClick: false,
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableCell,
      TableHeader,
      ResizableImage.configure({
        allowBase64: !reportId,
      }),
      CodeBlockLowlight.configure({
        lowlight,
      }),
    ],
    content,
    editable,
    onUpdate: ({ editor }) => {
      isLocalUpdate.current = true
      onChange(editor.getHTML())

      // Auto-upload base64 images to server
      const rid = reportIdRef.current
      if (!rid) return

      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'image' && node.attrs.src?.startsWith('data:')) {
          const base64 = node.attrs.src
          if (uploadingRef.current.has(base64)) return
          uploadingRef.current.add(base64)

          // Convert base64 to File
          const [header, data] = base64.split(',')
          const mime = header.match(/:(.*?);/)?.[1] || 'image/png'
          const bytes = atob(data)
          const arr = new Uint8Array(bytes.length)
          for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i)
          const file = new File([arr], `pasted-image.${mime.split('/')[1]}`, { type: mime })

          uploadImage(rid, file).then(({ url }) => {
            editor.state.doc.descendants((n, p) => {
              if (n.type.name === 'image' && n.attrs.src === base64) {
                editor.view.dispatch(
                  editor.state.tr.setNodeMarkup(p, null, { ...n.attrs, src: url })
                )
              }
            })
            uploadingRef.current.delete(base64)
            onImageUploadedRef.current?.(editorRef.current?.getHTML())
          }).catch(err => {
            console.error('Image upload failed:', err)
            uploadingRef.current.delete(base64)
          })
        }
      })
    },
    onSelectionUpdate: () => {
      setTick(t => t + 1)
    },
    editorProps: {
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items
        if (!items) return false

        for (let i = 0; i < items.length; i++) {
          if (items[i].type.startsWith('image/')) {
            event.preventDefault()
            const file = items[i].getAsFile()
            if (!file) return true

            const rid = reportIdRef.current
            if (rid) {
              uploadImage(rid, file).then(({ url }) => {
                editorRef.current?.commands.setImage({ src: url })
                onImageUploadedRef.current?.(editorRef.current?.getHTML())
              }).catch(err => console.error('Image upload failed:', err))
            } else {
              // Fallback to base64 (e.g. finding templates)
              const reader = new FileReader()
              reader.onload = (e) => {
                const base64 = e.target?.result
                if (base64 && typeof base64 === 'string') {
                  editorRef.current?.commands.setImage({ src: base64 })
                }
              }
              reader.readAsDataURL(file)
            }
            return true
          }
        }
        return false
      },
      handleDrop: (view, event) => {
        const files = event.dataTransfer?.files
        if (!files || files.length === 0) return false

        for (let i = 0; i < files.length; i++) {
          if (files[i].type.startsWith('image/')) {
            event.preventDefault()
            const rid = reportIdRef.current
            if (rid) {
              uploadImage(rid, files[i]).then(({ url }) => {
                editorRef.current?.commands.setImage({ src: url })
                onImageUploadedRef.current?.(editorRef.current?.getHTML())
              }).catch(err => console.error('Image upload failed:', err))
            } else {
              const reader = new FileReader()
              reader.onload = (e) => {
                const base64 = e.target?.result
                if (base64 && typeof base64 === 'string') {
                  editorRef.current?.commands.setImage({ src: base64 })
                }
              }
              reader.readAsDataURL(files[i])
            }
            return true
          }
        }
        return false
      },
    },
  })

  editorRef.current = editor

  // Sync external content changes (e.g. AI generation) into the editor
  useEffect(() => {
    if (!editor || isLocalUpdate.current) {
      isLocalUpdate.current = false
      return
    }
    if (content !== editor.getHTML()) {
      editor.commands.setContent(content || '', false)
    }
  }, [content, editor])

  if (!editor) {
    return null
  }

  return (
    <div className="rich-text-editor flex flex-col h-full relative">
      {/* Toolbar */}
      {editable && <div className={`flex flex-wrap items-center gap-1 p-2 border-b border-border ${editorBg} rounded-t-xl`}>
        {label && (
          <>
            <span className="text-xs font-medium text-text-muted uppercase tracking-wide px-1">{label}</span>
            <ToolbarDivider />
          </>
        )}
        {/* Text Style */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBold().run()}
            active={editor.isActive('bold')}
            title="Bold (Ctrl+B)"
          >
            <BoldIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleItalic().run()}
            active={editor.isActive('italic')}
            title="Italic (Ctrl+I)"
          >
            <ItalicIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            active={editor.isActive('underline')}
            title="Underline (Ctrl+U)"
          >
            <UnderlineIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleStrike().run()}
            active={editor.isActive('strike')}
            title="Strikethrough"
          >
            <StrikeIcon />
          </ToolbarButton>
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Headings Dropdown */}
        <div className="relative">
          <button
            onClick={() => setHeadingDropdownOpen(!headingDropdownOpen)}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors text-text-muted hover:text-text hover:bg-hover"
          >
            <span className="font-semibold min-w-[1.5rem] text-center">
              {headingOptions.find(h => h.level ? editor.isActive('heading', { level: h.level }) : editor.isActive('paragraph'))?.shortLabel || 'P'}
            </span>
            <svg className={`w-3 h-3 transition-transform ${headingDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {headingDropdownOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setHeadingDropdownOpen(false)} />
              <div className="absolute left-0 top-full mt-1 w-36 bg-surface border border-border rounded-xl shadow-lg z-20 py-1 overflow-hidden">
                {headingOptions.map((option) => {
                  const isActive = option.level
                    ? editor.isActive('heading', { level: option.level })
                    : editor.isActive('paragraph')
                  return (
                    <button
                      key={option.shortLabel}
                      onClick={() => {
                        if (option.level) {
                          editor.chain().focus().toggleHeading({ level: option.level }).run()
                        } else {
                          editor.chain().focus().setParagraph().run()
                        }
                        setHeadingDropdownOpen(false)
                      }}
                      className={`w-full px-3 py-1.5 text-left transition-colors flex items-center justify-between ${
                        isActive ? 'bg-lavender/10 text-lavender' : 'text-text hover:bg-hover'
                      }`}
                    >
                      <span className={option.size}>
                        {option.label}
                      </span>
                      <span className="text-xs font-mono text-text-muted">{option.shortLabel}</span>
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>

        <ToolbarDivider />

        {/* Lists */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            active={editor.isActive('bulletList')}
            title="Bullet List"
          >
            <BulletListIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            active={editor.isActive('orderedList')}
            title="Numbered List"
          >
            <OrderedListIcon />
          </ToolbarButton>
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Alignment */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            active={editor.isActive({ textAlign: 'left' })}
            title="Align Left"
          >
            <AlignLeftIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            active={editor.isActive({ textAlign: 'center' })}
            title="Align Center"
          >
            <AlignCenterIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            active={editor.isActive({ textAlign: 'right' })}
            title="Align Right"
          >
            <AlignRightIcon />
          </ToolbarButton>
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Code & Quote */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleCode().run()}
            active={editor.isActive('code')}
            title="Inline Code"
          >
            <CodeIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            active={editor.isActive('codeBlock')}
            title="Code Block"
          >
            <CodeBlockIcon />
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            active={editor.isActive('blockquote')}
            title="Quote"
          >
            <QuoteIcon />
          </ToolbarButton>
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Table */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
            title="Insert Table"
          >
            <TableIcon />
          </ToolbarButton>
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Link */}
        <ToolbarGroup>
          <ToolbarButton
            onClick={() => {
              const previousUrl = editor.getAttributes('link').href || ''
              setLinkUrl(previousUrl)
              setLinkModalOpen(true)
            }}
            active={editor.isActive('link')}
            title="Add Link"
          >
            <LinkIcon />
          </ToolbarButton>
          {editor.isActive('link') && (
            <ToolbarButton
              onClick={() => editor.chain().focus().unsetLink().run()}
              title="Remove Link"
            >
              <UnlinkIcon />
            </ToolbarButton>
          )}
        </ToolbarGroup>

        <ToolbarDivider />

        {/* Text Color */}
        <ToolbarGroup>
          <div className="relative">
            <button
              onClick={() => { setTextColorOpen(!textColorOpen); setHighlightColorOpen(false) }}
              title="Text Color"
              className={`p-2 rounded-lg text-sm font-medium transition-colors ${
                textColorOpen ? 'bg-lavender/20 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
              }`}
            >
              <div className="flex flex-col items-center gap-0.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4L6 20m6-16l6 16m-9-4h6" />
                </svg>
                <div className="w-4 h-1 rounded-full" style={{ backgroundColor: editor.getAttributes('textStyle').color || 'currentColor' }} />
              </div>
            </button>
            {textColorOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTextColorOpen(false)} />
                <ColorSwatchPopover
                  currentColor={editor.getAttributes('textStyle').color}
                  onSelect={(color) => {
                    if (color) {
                      editor.chain().focus().setColor(color).run()
                    } else {
                      editor.chain().focus().unsetColor().run()
                    }
                    setTextColorOpen(false)
                  }}
                />
              </>
            )}
          </div>

          {/* Highlight Color */}
          <div className="relative">
            <button
              onClick={() => { setHighlightColorOpen(!highlightColorOpen); setTextColorOpen(false) }}
              title="Highlight Color"
              className={`p-2 rounded-lg text-sm font-medium transition-colors ${
                highlightColorOpen ? 'bg-lavender/20 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
              }`}
            >
              <div className="flex flex-col items-center gap-0.5">
                <HighlighterIcon />
                <div className="w-4 h-1 rounded-full" style={{ backgroundColor: editor.getAttributes('highlight').color || '#FDE047' }} />
              </div>
            </button>
            {highlightColorOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setHighlightColorOpen(false)} />
                <ColorSwatchPopover
                  currentColor={editor.getAttributes('highlight').color}
                  onSelect={(color) => {
                    if (color) {
                      editor.chain().focus().toggleHighlight({ color }).run()
                    } else {
                      editor.chain().focus().unsetHighlight().run()
                    }
                    setHighlightColorOpen(false)
                  }}
                />
              </>
            )}
          </div>
        </ToolbarGroup>

        <div className="ml-auto" />

        {/* Shortcuts */}
        {showShortcuts && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setShortcutsOpen(!shortcutsOpen)}
            className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${
              shortcutsOpen ? 'bg-lavender/10 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
            }`}
            title="Keyboard shortcuts"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5zm4 4h.01M11 9h.01M15 9h.01M7 13h10" />
            </svg>
          </button>

          {shortcutsOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShortcutsOpen(false)} />
              <ShortcutsPopover onClose={() => setShortcutsOpen(false)} />
            </>
          )}
        </div>
        )}

        {onGenerate && (
          <>
            <div className="relative">
              <button
                onClick={() => !isGenerating && setShowGenerateMenu(!showGenerateMenu)}
                disabled={isGenerating}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  isGenerating
                    ? 'bg-lavender/10 text-lavender cursor-wait'
                    : 'text-text-muted hover:text-lavender hover:bg-lavender/10'
                }`}
              >
                {isGenerating ? (
                  <>
                    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Generating...
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                    </svg>
                    AI
                    <svg className={`w-3 h-3 transition-transform ${showGenerateMenu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </>
                )}
              </button>

              {showGenerateMenu && (
                <>
                  <div className="fixed inset-0 z-10" onMouseDown={() => setShowGenerateMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 w-56 bg-surface border border-border rounded-xl shadow-lg z-20 py-1 overflow-hidden">
                    <button
                      onClick={() => {
                        setShowGenerateMenu(false)
                        setPreGenerateContent(editor?.getHTML() || '')
                        onGenerate('generate')
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-hover transition-colors"
                    >
                      <div className="text-xs font-medium text-text">Generate</div>
                      <div className="text-[11px] text-text-muted">Write content from scratch using AI</div>
                    </button>
                    <button
                      onClick={() => {
                        setShowGenerateMenu(false)
                        setPreGenerateContent(editor?.getHTML() || '')
                        onGenerate('polish')
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-hover transition-colors"
                    >
                      <div className="text-xs font-medium text-text">Polish</div>
                      <div className="text-[11px] text-text-muted">Fix grammar and clarity, keep structure and images</div>
                    </button>
                  </div>
                </>
              )}
            </div>
            {preGenerateContent !== null && !isGenerating && (
              <button
                onClick={() => {
                  onChange(preGenerateContent)
                  setPreGenerateContent(null)
                }}
                className="flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-text-muted hover:text-warning hover:bg-warning/10 transition-colors"
              >
                <svg className="w-3.5 h-3.5 shrink-0 -translate-y-px" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a5 5 0 010 10H9m-6-10l4-4m-4 4l4 4" />
                </svg>
                <span>Revert</span>
              </button>
            )}
            <Tooltip text="Customize prompts in Settings">
              <button
                type="button"
                className="w-5 h-5 flex items-center justify-center text-text-muted hover:text-lavender transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </button>
            </Tooltip>
          </>
        )}
      </div>}

      {/* Editor Content */}
      <EditorContent
        editor={editor}
        className={`flex-1 overflow-y-auto ${editorBg} ${editable ? 'rounded-b-xl' : 'rounded-xl'}`}
      />

      {/* Link Modal */}
      <LinkModal
        isOpen={linkModalOpen}
        onClose={() => { setLinkModalOpen(false); setLinkUrl('') }}
        linkUrl={linkUrl}
        setLinkUrl={setLinkUrl}
        onApply={() => {
          if (linkUrl) {
            editor.chain().focus().setLink({ href: linkUrl }).run()
          } else {
            editor.chain().focus().unsetLink().run()
          }
          setLinkModalOpen(false)
          setLinkUrl('')
        }}
      />

    </div>
  )
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl'
const alt = isMac ? '⌥' : 'Alt'
const shift = isMac ? '⇧' : 'Shift'

const shortcutGroups = [
  {
    title: 'Formatting',
    items: [
      { label: 'Bold', keys: `${mod} B` },
      { label: 'Italic', keys: `${mod} I` },
      { label: 'Underline', keys: `${mod} U` },
      { label: 'Strikethrough', keys: `${mod} ${shift} X` },
      { label: 'Inline Code', keys: `${mod} E` },
    ]
  },
  {
    title: 'Headings',
    items: [
      { label: 'Heading 1–6', keys: `${mod} ${alt} 1-6` },
    ]
  },
  {
    title: 'Blocks',
    items: [
      { label: 'Bullet List', keys: `${mod} ${shift} 8` },
      { label: 'Ordered List', keys: `${mod} ${shift} 7` },
      { label: 'Blockquote', keys: `${mod} ${shift} B` },
      { label: 'Code Block', keys: `${mod} ${alt} C` },
    ]
  },
  {
    title: 'Alignment',
    items: [
      { label: 'Align Left', keys: `${mod} ${shift} L` },
      { label: 'Align Center', keys: `${mod} ${shift} E` },
      { label: 'Align Right', keys: `${mod} ${shift} R` },
    ]
  },
  {
    title: 'Other',
    items: [
      { label: 'Undo', keys: `${mod} Z` },
      { label: 'Redo', keys: `${mod} ${shift} Z` },
      { label: 'Hard Break', keys: `${shift} Enter` },
    ]
  },
]

function ShortcutsPopover() {
  return (
    <div className="absolute right-0 top-full mt-1 w-64 bg-surface border border-border rounded-xl shadow-lg z-20 py-2 max-h-80 overflow-y-auto">
      {shortcutGroups.map((group) => (
        <div key={group.title} className="mb-1">
          <p className="px-3 py-1 text-[10px] font-medium text-text-muted uppercase tracking-wide">{group.title}</p>
          {group.items.map((item) => (
            <div key={item.label} className="flex items-center justify-between px-3 py-1">
              <span className="text-xs text-text">{item.label}</span>
              <kbd className="text-[10px] font-mono text-text-muted bg-hover px-1.5 py-0.5 rounded">{item.keys}</kbd>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function LinkModal({ isOpen, onClose, linkUrl, setLinkUrl, onApply }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)

  if (!visible) return null

  return createPortal(
    <>
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className={`w-full max-w-sm bg-surface border border-border rounded-xl shadow-lg pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >

          <form
            onSubmit={(e) => {
              e.preventDefault()
              onApply()
            }}
            className="flex items-center gap-2 p-3"
          >
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 h-10 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
              autoFocus
            />
            <Button onClick={onApply}>
              Apply
            </Button>
          </form>
        </div>
      </div>
    </>,
    document.body
  )
}

function ToolbarGroup({ children }) {
  return <div className="flex items-center gap-0.5">{children}</div>
}

function ToolbarButton({ children, onClick, active, disabled, title }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`p-2 rounded-lg text-sm font-medium transition-colors ${
        active
          ? 'bg-lavender/20 text-lavender'
          : disabled
          ? 'text-text-muted/50 cursor-not-allowed'
          : 'text-text-muted hover:text-text hover:bg-hover'
      }`}
    >
      {children}
    </button>
  )
}

function ToolbarDivider() {
  return <div className="w-px h-6 bg-border mx-1" />
}

function ColorSwatchPopover({ currentColor, onSelect }) {
  return (
    <div className="absolute left-0 top-full mt-1 bg-surface border border-border rounded-xl shadow-lg z-20 p-2 w-[168px]">
      <div className="grid grid-cols-5 gap-1.5 mb-2">
        {PRESET_COLORS.map((color) => (
          <button
            key={color}
            onClick={() => onSelect(color)}
            className={`w-5 h-5 rounded-full transition-transform hover:scale-125 ${
              currentColor === color ? 'ring-2 ring-offset-1 ring-lavender' : ''
            }`}
            style={{ backgroundColor: color, border: color === '#FFFFFF' ? '1px solid var(--color-border)' : 'none' }}
            title={color}
          />
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-border pt-2">
        <label className="flex items-center gap-1.5 cursor-pointer text-xs text-text-muted hover:text-text transition-colors">
          <input
            type="color"
            value={currentColor || '#000000'}
            onChange={(e) => onSelect(e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0 p-0 bg-transparent [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded [&::-webkit-color-swatch]:border-border [&::-webkit-color-swatch]:border"
          />
          Custom
        </label>
        <button
          onClick={() => onSelect(null)}
          className="ml-auto text-xs text-text-muted hover:text-text transition-colors"
        >
          Clear
        </button>
      </div>
    </div>
  )
}

// Icons
const HighlighterIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
  </svg>
)

const BoldIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 4h8a4 4 0 014 4 4 4 0 01-4 4H6z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 12h9a4 4 0 014 4 4 4 0 01-4 4H6z" />
  </svg>
)

const ItalicIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 4h4m4 0h-4m-4 16h4m4 0h-4m-2-16l-4 16" />
  </svg>
)

const UnderlineIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 3v7a6 6 0 006 6 6 6 0 006-6V3M4 21h16" />
  </svg>
)

const StrikeIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 4H9a3 3 0 000 6h6a3 3 0 010 6H8M4 12h16" />
  </svg>
)

const BulletListIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12" />
  </svg>
)

const OrderedListIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h12M8 18h12" />
    <text x="2" y="8" fontSize="6" fill="currentColor">1</text>
    <text x="2" y="14" fontSize="6" fill="currentColor">2</text>
    <text x="2" y="20" fontSize="6" fill="currentColor">3</text>
  </svg>
)

const AlignLeftIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h14" />
  </svg>
)

const AlignCenterIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M7 12h10M5 18h14" />
  </svg>
)

const AlignRightIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M10 12h10M6 18h14" />
  </svg>
)

const CodeIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
  </svg>
)

const CodeBlockIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
)

const QuoteIcon = () => (
  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
    <path d="M4.583 17.321C3.553 16.227 3 15 3 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311 1.804.167 3.226 1.648 3.226 3.489a3.5 3.5 0 01-3.5 3.5c-1.073 0-2.099-.49-2.748-1.179zm10 0C13.553 16.227 13 15 13 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311 1.804.167 3.226 1.648 3.226 3.489a3.5 3.5 0 01-3.5 3.5c-1.073 0-2.099-.49-2.748-1.179z" />
  </svg>
)

const TableIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 14h18M10 3v18M14 3v18M3 6a2 2 0 012-2h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6z" />
  </svg>
)

const LinkIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
  </svg>
)

const UnlinkIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3m14-4V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2h7" />
  </svg>
)

export default RichTextEditor
