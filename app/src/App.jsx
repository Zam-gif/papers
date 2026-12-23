import { useState } from 'react'
import { BookOpenText, LayoutDashboard, Library, Plus } from 'lucide-react'
import { Button } from './components/ui/button'
import PaperForm from './components/PaperForm'
import PaperLibrary from './components/Library'
import { loadPapers } from './lib/papers'
import Navigation from './components/Navigation'
import Overview from './components/Overview'

const sections = [
  {
    id: 'dashboard', title: 'Обзор', icon: LayoutDashboard,
    eyebrow: 'Исследовательская работа',
    description: 'Ваша библиотека и прогресс чтения. Все показатели — по сохранённым публикациям.',
  },
  {
    id: 'library', title: 'Библиотека', icon: Library,
    eyebrow: 'Рабочая область',
    description: 'Источники для вашей научной работы. От чтения — к собственным выводам.',
  },
  {
    id: 'reading', title: 'Список чтения', icon: BookOpenText,
    eyebrow: 'Работа с источниками',
    description: 'Все публикации по этапам чтения. Поиск и фильтры библиотеки не ограничивают эту доску.',
  },
]

// Показывает выбранный раздел и общую панель приложения.
export default function App() {
  const [section, setSection] = useState(sections[0])
  const [papers, setPapers] = useState(loadPapers)
  const [activeId, setActiveId] = useState(null)
  const active = papers?.find(item => item.id === activeId)
  const [editor, setEditor] = useState(null)

  // Обновляет список на экране только после успешной записи в браузер.
  function savePaper(values) {
    const { paper } = editor
    const next = paper
      ? papers.map(item => item.id === paper.id ? { ...item, ...values } : item)
      : [{ ...values, id: crypto.randomUUID(), addedAt: Date.now(), conclusions: '', quotes: [] }, ...papers]
    if (!persist(next)) return false
    if (!paper) setActiveId(null)
    setSection(sections[1])
    setEditor(null)
    return true
  }

  // Записывает полную библиотеку перед обновлением экрана.
  function persist(next) {
    try {
      localStorage.setItem('papers', JSON.stringify(next))
    } catch {
      return false
    }
    setPapers(next)
    return true
  }

  return (
    <div className="grid min-h-screen grid-cols-1 grid-rows-[auto_1fr] lg:grid-cols-[248px_minmax(0,1fr)] lg:grid-rows-1">
      <title>{(active?.title ?? section.title) + ' — Research Paper Tracker'}</title>
      <a href="#main-content" className="sr-only focus:fixed focus:top-2 focus:left-4 focus:z-20 focus:not-sr-only focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">К содержимому</a>
      <Navigation sections={sections} current={section} onSelect={next => { setActiveId(null); setSection(next) }} />
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-outline-variant bg-surface p-4 md:px-6 md:py-3">
          <div>
            <p className="font-semibold">Research Paper Tracker</p>
            <p className="mt-1 text-[.78rem] text-on-surface-variant">Публикации, чтение и научные записи</p>
          </div>
          <Button disabled={!papers} aria-haspopup="dialog" onClick={event => setEditor({ opener: event.currentTarget })} className="min-h-11 px-5 text-base disabled:opacity-100 max-[480px]:w-full">
            <Plus aria-hidden="true" /> Добавить статью
          </Button>
        </header>
        <main id="main-content" tabIndex={-1} className="scroll-mt-36 p-4 pt-5 md:p-6">
          <div hidden={!!active}>
            <p className="text-xs font-semibold tracking-[.08em] text-on-surface-variant uppercase">{section.eyebrow}</p>
            <h1 aria-live="polite" className="mt-1.5 mb-2 text-[clamp(1.65rem,2.5vw,2rem)] leading-tight tracking-tight">{section.title}</h1>
            <p className="mb-5 max-w-[64ch] text-[.95rem] text-on-surface-variant">{section.description}</p>
          </div>
          {!papers ? (
            <p role="alert">Не удалось прочитать сохранённую библиотеку. Запись заблокирована, чтобы не потерять данные. Проверьте хранилище и обновите страницу.</p>
          ) : (
            <div hidden={section.id !== 'library'}>
              <PaperLibrary
                active={active}
                onOpen={setActiveId}
                papers={papers}
                onSave={changes => persist(papers.map(item => item === active ? { ...item, ...changes } : item))}
                onDelete={paper => persist(papers.filter(item => item.id !== paper.id))}
                onEdit={(paper, opener) => setEditor({ paper, opener })}
              />
            </div>
          )}
          {papers && section.id !== 'library' && (
            <Overview papers={papers} reading={section.id === 'reading'}
              onOpen={id => { setSection(sections[1]); setActiveId(id) }}
              onStatus={(paper, status) => persist(papers.map(item => item === paper ? { ...item, status } : item))}
            />
          )}
          {editor && <PaperForm {...editor} papers={papers} onClose={() => setEditor(null)} onSave={savePaper} />}
        </main>
      </div>
    </div>
  )
}
