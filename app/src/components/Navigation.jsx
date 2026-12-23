import { Button } from './ui/button'

// Размещает меню сверху на телефоне и слева на компьютере.
export default function Navigation({ sections, current, onSelect }) {
  return (
    <aside aria-label="Рабочая среда исследователя" className="flex flex-col gap-7 bg-primary px-4 py-2.5 text-primary-foreground lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:px-[18px] lg:py-6">
      <div className="hidden gap-3 lg:flex">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-material-md bg-primary-container text-sm font-bold text-on-primary-container">RP</span>
        <div>
          <p className="font-semibold leading-snug">Research Paper<br />Tracker</p>
          <p className="mt-1 text-xs text-primary-container">Рабочая среда исследователя</p>
        </div>
      </div>
      <nav aria-label="Основная навигация" className="grid grid-cols-3 gap-2 lg:grid-cols-1">
        {sections.map((section) => (
          <Button key={section.id} type="button" variant="ghost"
            aria-current={section === current ? 'page' : undefined}
            onClick={() => onSelect(section)}
            className="h-auto min-h-11 min-w-0 cursor-pointer flex-col gap-1 px-1 py-2 text-xs font-normal whitespace-normal hover:bg-primary-container hover:text-on-primary-container focus-visible:ring-primary-container aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container sm:flex-row sm:gap-3 sm:py-3 sm:text-sm lg:justify-start">
            <section.icon className="size-5" aria-hidden="true" />
            {section.title}
          </Button>
        ))}
      </nav>
      <p className="mt-auto hidden border-t border-primary-container pt-4 text-[.8rem] lg:block">
        Личная библиотека
        <span className="mt-1 block text-primary-container">Данные хранятся в этом браузере</span>
      </p>
    </aside>
  )
}
