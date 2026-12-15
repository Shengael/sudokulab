export function SiteNavigation() {
  const section = new URLSearchParams(location.search);
  const links = [
    { href: "./?games=1", label: "Jeux", current: section.has("games") },
    { href: "./", label: "Sudoku", current: section.size === 0 || section.has("local") || section.has("session") },
    { href: "./?learning=1", label: "Apprendre", current: section.has("learning") },
    { href: "./?history=1", label: "Historique", current: section.has("history") },
  ];
  return <nav className="site-nav" aria-label="Navigation principale">
    {links.map(({ href, label, current }) => <a key={href} href={href} aria-current={current ? "page" : undefined}>{label}</a>)}
  </nav>;
}

export function SudokuMark() {
  return <div className="sudoku-mark" aria-hidden="true">
    {Array.from({ length: 9 }, (_, index) => <span key={index} />)}
  </div>;
}

export function Games() {
  return <main className="shell shelf-shell">
    <header className="masthead"><h1>Jeux</h1><SiteNavigation /></header>
    <a className="shelf-game" href="./">
      <SudokuMark />
      <div><h2>Sudoku</h2><p>Grilles de 4 × 4 à 16 × 16</p><strong>Ouvrir le jeu</strong></div>
    </a>
  </main>;
}
