import {
  PanelLeftClose,PanelLeftOpen,Plus,Minus,FolderOpen,FolderPlus,Folder,Files,FileText,ListTree,RefreshCw,Moon,Sun,Settings2,
  Save,FilePenLine,Search,Maximize,Minimize,Ellipsis,Printer,FileOutput,PenLine,CodeXml,BookOpen,X,Check,
  Bold,Italic,Strikethrough,Undo2,Redo2,ChevronDown,ChevronRight,List,ListOrdered,ListTodo,TextQuote,
  Link,Image,Table2,SquareCode,Code,Radical,SeparatorHorizontal,Keyboard,Info,FilePlus2,ClipboardCopy,
  FolderSearch,CircleCheck,AlignJustify,Scissors,ClipboardPaste,Workflow,
  AlignLeft,AlignCenter,AlignRight
} from 'lucide'
// Keep the operation visible when the table toolbar collapses to icons.
function tableIcon(column,add){
  const edge='M20 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h6'
  return [['path',{d:edge+(column?'M11 3v17':'M3 11h17')+'M14 18h8'+(add?'M18 14v8':'')}]]
}
const icons={
  AddRow:tableIcon(false,true),AddColumn:tableIcon(true,true),
  DeleteRow:tableIcon(false,false),DeleteColumn:tableIcon(true,false),
  PanelLeftClose,PanelLeftOpen,Plus,Minus,FolderOpen,FolderPlus,Folder,Files,FileText,ListTree,RefreshCw,Moon,Sun,Settings2,
  Save,FilePenLine,Search,Maximize,Minimize,Ellipsis,Printer,FileOutput,PenLine,CodeXml,BookOpen,X,Check,
  Bold,Italic,Strikethrough,Undo2,Redo2,ChevronDown,ChevronRight,List,ListOrdered,ListTodo,TextQuote,
  Link,Image,Table2,SquareCode,Code,Radical,SeparatorHorizontal,Keyboard,Info,FilePlus2,ClipboardCopy,
  FolderSearch,CircleCheck,AlignJustify,Scissors,ClipboardPaste,Workflow,
  AlignLeft,AlignCenter,AlignRight
}
export function icon(name,size=17){
  const paths=icons[name]
  if (!paths) return ''
  const body=paths.map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+body+'</svg>'
}
export function hydrate(root=document){
  for(const el of root.querySelectorAll('[data-icon]')){
    el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon,el.classList.contains('slim')?14:17))
    if(!el.textContent.trim() && el.title) el.setAttribute('aria-label',el.title)
  }
}