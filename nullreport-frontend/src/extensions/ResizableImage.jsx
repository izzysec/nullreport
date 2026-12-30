import { useState, useRef, useEffect, useCallback } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'

function ImageNode({ node, updateAttributes, deleteNode, editor, selected }) {
  const [showToolbar, setShowToolbar] = useState(false)
  const [inputValue, setInputValue] = useState('')
  const wrapperRef = useRef(null)
  const toolbarRef = useRef(null)

  const { src, alt, title, width, alignment } = node.attrs
  const isEditable = editor.isEditable

  // Sync input value when toolbar opens or width changes externally
  useEffect(() => {
    if (showToolbar) {
      // Parse current px value for the input, or leave blank for auto
      if (width && width !== 'auto') {
        setInputValue(parseInt(width, 10) || '')
      } else {
        setInputValue('')
      }
    }
  }, [showToolbar, width])

  const handleClick = useCallback(() => {
    if (isEditable) {
      setShowToolbar(true)
    }
  }, [isEditable])

  const applyWidth = useCallback((val) => {
    const num = parseInt(val, 10)
    if (num > 0) {
      updateAttributes({ width: `${num}px` })
    } else {
      updateAttributes({ width: 'auto' })
      setInputValue('')
    }
  }, [updateAttributes])

  // Reposition toolbar when it opens or width/alignment changes
  useEffect(() => {
    if (!showToolbar || !toolbarRef.current || !wrapperRef.current) return
    const img = wrapperRef.current.querySelector('img')
    if (!img) return

    const toolbar = toolbarRef.current
    const imgRect = img.getBoundingClientRect()
    const wrapperRect = wrapperRef.current.getBoundingClientRect()

    const toolbarWidth = toolbar.offsetWidth
    const toolbarHeight = toolbar.offsetHeight
    const imgCenterRelative = (imgRect.left - wrapperRect.left) + imgRect.width / 2
    let left = imgCenterRelative - toolbarWidth / 2
    left = Math.max(0, Math.min(left, wrapperRect.width - toolbarWidth))
    toolbar.style.left = `${left}px`

    // Pin to the bottom inside edge of the image
    const imgBottom = imgRect.bottom - wrapperRect.top
    toolbar.style.top = `${imgBottom - toolbarHeight - 6}px`
  }, [showToolbar, width, alignment])

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={`image-node-wrapper image-align-${alignment}`}
      data-drag-handle
    >
      {/* Click-outside backdrop */}
      {showToolbar && (
        <div
          className="fixed inset-0 z-10"
          onClick={(e) => {
            e.stopPropagation()
            setShowToolbar(false)
          }}
        />
      )}

      {/* Floating toolbar */}
      {showToolbar && (
        <div
          ref={toolbarRef}
          className="absolute bg-surface border border-border rounded-xl shadow-lg z-20 px-2 py-1 flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Width input */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-medium text-text-muted uppercase">W</span>
            <input
              type="number"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onBlur={() => applyWidth(inputValue)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  applyWidth(inputValue)
                }
              }}
              placeholder="auto"
              min={1}
              className="w-16 h-6 px-1.5 text-xs text-text bg-hover border border-border rounded-lg text-center focus:outline-none focus:border-lavender [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="text-[10px] text-text-muted">px</span>
          </div>

          {/* Reset to original */}
          <button
            onClick={() => {
              updateAttributes({ width: 'auto' })
              setInputValue('')
            }}
            className={`px-1.5 py-1 text-[10px] font-medium rounded-lg transition-colors ${
              !width || width === 'auto'
                ? 'bg-lavender/20 text-lavender'
                : 'text-text-muted hover:text-text hover:bg-hover'
            }`}
            title="Reset to original size"
          >
            Auto
          </button>

          <div className="w-px h-5 bg-border mx-0.5" />

          {/* Alignment */}
          <button
            onClick={() => updateAttributes({ alignment: 'left' })}
            className={`p-1.5 rounded-lg transition-colors ${
              alignment === 'left' ? 'bg-lavender/20 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
            }`}
            title="Align left"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h14" />
            </svg>
          </button>
          <button
            onClick={() => updateAttributes({ alignment: 'center' })}
            className={`p-1.5 rounded-lg transition-colors ${
              alignment === 'center' ? 'bg-lavender/20 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
            }`}
            title="Align center"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M7 12h10M5 18h14" />
            </svg>
          </button>
          <button
            onClick={() => updateAttributes({ alignment: 'right' })}
            className={`p-1.5 rounded-lg transition-colors ${
              alignment === 'right' ? 'bg-lavender/20 text-lavender' : 'text-text-muted hover:text-text hover:bg-hover'
            }`}
            title="Align right"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M10 12h10M6 18h14" />
            </svg>
          </button>

          <div className="w-px h-5 bg-border mx-0.5" />

          {/* Delete */}
          <button
            onClick={() => deleteNode()}
            className="p-1.5 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors"
            title="Delete image"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      )}

      <img
        src={src}
        alt={alt || ''}
        title={title || ''}
        style={{ width: width || 'auto' }}
        className={`rounded-lg ${selected && isEditable ? 'ring-2 ring-lavender ring-offset-2' : ''}`}
        onClick={handleClick}
        draggable={false}
      />
    </NodeViewWrapper>
  )
}

export const ResizableImage = Node.create({
  name: 'image',

  group: 'block',

  atom: true,

  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      title: { default: null },
      width: { default: 'auto' },
      alignment: { default: 'left' },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'img[src]',
        getAttrs: (dom) => {
          const style = dom.getAttribute('style') || ''
          const widthMatch = style.match(/width:\s*(\d+px)/)
          const parent = dom.parentElement
          let alignment = 'left'
          if (parent) {
            const parentStyle = parent.getAttribute('style') || ''
            const alignMatch = parentStyle.match(/text-align:\s*(left|center|right)/)
            if (alignMatch) alignment = alignMatch[1]
          }
          return {
            src: dom.getAttribute('src'),
            alt: dom.getAttribute('alt'),
            title: dom.getAttribute('title'),
            width: widthMatch ? widthMatch[1] : 'auto',
            alignment,
          }
        },
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const { width, alignment, ...imgAttrs } = HTMLAttributes
    const styleWidth = width && width !== 'auto' ? `width: ${width}` : ''
    const imgTag = ['img', mergeAttributes(imgAttrs, {
      style: styleWidth || undefined,
    })]

    return ['div', { style: `text-align: ${alignment || 'left'}` }, imgTag]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNode)
  },

  addCommands() {
    return {
      setImage: (options) => ({ commands }) => {
        return commands.insertContent({
          type: this.name,
          attrs: options,
        })
      },
    }
  },
})
