import { useState } from 'react'
import PaperCard from './components/PaperCard.jsx'
import PaperForm from './components/PaperForm.jsx'
import './App.css'

const initialPapers = [
  {
    id: 'a-mathematical-theory-of-communication',
    title: 'A Mathematical Theory of Communication',
    authors: 'Claude E. Shannon',
    year: 1948,
    status: 'toread',
  },
  {
    id: 'deep-learning',
    title: 'Deep learning',
    authors: 'Yann LeCun, Yoshua Bengio, Geoffrey Hinton',
    year: 2015,
    status: 'reading',
  },
  {
    id: 'the-unreasonable-effectiveness-of-mathematics',
    title: 'The Unreasonable Effectiveness of Mathematics in the Natural Sciences',
    authors: 'Eugene P. Wigner',
    year: 1960,
    status: 'done',
  },
]

function App() {
  const [papers, setPapers] = useState(initialPapers)
  const [arePapersVisible, setArePapersVisible] = useState(true)

  function addPaper(fields) {
    const paper = { ...fields, id: crypto.randomUUID(), status: 'toread' }
    setPapers((previousPapers) => [...previousPapers, paper])
    setArePapersVisible(true)
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="mb-6 text-headline-small font-semibold text-primary sm:text-headline-large">
        Research Paper Tracker на React
      </h1>
      <PaperForm onAdd={addPaper} />
      <p className="mb-2 text-body-medium text-on-surface-variant" role="status">
        Всего статей: {papers.length}
      </p>
      <button
        type="button"
        className="mb-4 min-h-11 cursor-pointer rounded-material-sm bg-secondary-container px-4 font-medium text-on-secondary-container"
        aria-expanded={arePapersVisible}
        aria-controls="papers-list"
        onClick={() => setArePapersVisible((wasVisible) => !wasVisible)}
      >
        {arePapersVisible ? 'Скрыть статьи' : 'Показать статьи'}
      </button>
      <ul id="papers-list" className={arePapersVisible ? 'grid gap-4' : 'hidden'} role="list">
        {papers.map((paper) => (
          <li key={paper.id}>
            <PaperCard
              title={paper.title}
              authors={paper.authors}
              year={paper.year}
              status={paper.status}
            />
          </li>
        ))}
      </ul>
    </main>
  )
}

export default App
