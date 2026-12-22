import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { sanitizeHtml } from '../lib/sanitize';
import { Icon } from './Icon';

function toEditorHtml(raw: string): string {
  const s = raw ?? '';
  if (!s.trim()) return '';
  if (/<(p|ul|ol|li|strong|em|h[1-6]|blockquote|pre|code|br|a)\b/i.test(s)) return sanitizeHtml(s);
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

export default function TaskRichEditor({ value, onSave }: { value: string; onSave: (html: string) => void }) {
  const lastSaved = useRef(value);
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } })],
    content: toEditorHtml(value),
    editorProps: { attributes: { class: 'kb-content' } },
    onBlur: ({ editor: e }) => {
      const html = e.isEmpty ? '' : e.getHTML();
      if (html !== lastSaved.current && toEditorHtml(lastSaved.current) !== html) {
        lastSaved.current = html;
        onSave(html);
      }
    },
  });

  useEffect(() => {
    lastSaved.current = value;
    if (editor && !editor.isFocused) {
      const next = toEditorHtml(value);
      if (editor.getHTML() !== next) editor.commands.setContent(next, { emitUpdate: false });
    }
  }, [value, editor]);

  if (!editor) return null;
  const c = () => editor.chain().focus();
  return (
    <div className="task-desc-editor">
      <div className="task-desc-bar">
        <button type="button" className={`kb-tb ${editor.isActive('bold') ? 'on' : ''}`} title="Fett" onMouseDown={(e) => e.preventDefault()} onClick={() => c().toggleBold().run()}><b>F</b></button>
        <button type="button" className={`kb-tb ${editor.isActive('italic') ? 'on' : ''}`} title="Kursiv" onMouseDown={(e) => e.preventDefault()} onClick={() => c().toggleItalic().run()}><i>K</i></button>
        <button type="button" className={`kb-tb ${editor.isActive('bulletList') ? 'on' : ''}`} title="Aufzählung" onMouseDown={(e) => e.preventDefault()} onClick={() => c().toggleBulletList().run()}><Icon name="list" size={14} /></button>
        <button type="button" className={`kb-tb ${editor.isActive('orderedList') ? 'on' : ''}`} title="Nummerierung" onMouseDown={(e) => e.preventDefault()} onClick={() => c().toggleOrderedList().run()}>1.</button>
        <button type="button" className={`kb-tb ${editor.isActive('codeBlock') ? 'on' : ''}`} title="Code" onMouseDown={(e) => e.preventDefault()} onClick={() => c().toggleCodeBlock().run()}>&lt;/&gt;</button>
      </div>
      <div className="task-desc-body">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
