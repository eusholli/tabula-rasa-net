// House style for exported documents. Tables may run across pages, with the header row repeated.
#show figure.where(kind: table): set block(breakable: true)
#show figure.where(kind: table): it => align(left, it.body)
#set table(
  inset: (x: 5pt, y: 4pt),
  stroke: (_, y) => if y == 0 { (bottom: 0.8pt) } else { (bottom: 0.3pt + luma(210)) },
  fill: (_, y) => if y == 0 { luma(242) },
)
#show table.cell: set par(justify: false)
#show table.cell: set align(left + top)
#show table.cell: set text(size: 8.5pt, hyphenate: false)
#show table.cell.where(y: 0): set text(weight: "bold")
#show link: set text(fill: rgb("#1f4e8c"))
#show heading: set block(above: 1.4em, below: 0.7em)
#show heading.where(level: 1): set text(size: 1.3em)
#show heading.where(level: 2): set text(size: 1.15em)
// A tall picture is capped at 10cm, so a page of images holds two with their captions, not one.
#show image: it => layout(size => {
  if measure(it, width: size.width).height > 10cm { image(it.source, height: 10cm, fit: "contain", alt: it.alt) } else { it }
})
