import PaperCard from './components/PaperCard.jsx'
import './App.css'

const papers = [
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
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="mb-6 text-headline-small font-semibold text-primary sm:text-headline-large">
        Research Paper Tracker на React
      </h1>
      <ul className="grid gap-4" role="list">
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
