# Campaign Verdict

A free, open-source decision tool for digital marketers. Enter what a campaign spent and what it produced. Get a verdict: **Scale, Continue, Hold, Fix or Kill**, with the maths behind it.

- Runs entirely in the browser. No server, no accounts, no data leaves the page.
- Rules, not guesses. Every verdict can be traced to the numbers shown on the card.
- One HTML file. Open `index.html` and it works.

## What it does

For each campaign it calculates:

- **Break-even ROAS** = 1 / gross margin
- **All-in ROAS** = revenue / (ad spend + other costs)
- A **95% confidence band** around ROAS, based on the number of sales
- **Funnel leaks**: each stage (click-through, click to lead, lead to qualified, qualified to sale) compared with the median of your own campaigns

## The five verdicts

| Verdict | Meaning |
|---|---|
| Scale | The whole confidence band is above break-even and ROAS is at least 1.5x break-even |
| Continue | The whole band is above break-even, but the cushion is thin |
| Hold | Too early, or the band crosses break-even. Says roughly how many more sales would settle it |
| Fix | Proven loss-making, but close enough to repair. Points to the biggest funnel leak |
| Kill | Proven loss-making and under 0.5x break-even |

All thresholds (minimum days, scale ratio, kill ratio, leak ratio, stop-loss) are editable in Settings.

## Limits

- It only sees the numbers you enter. Check attribution, seasonality and sales lag before moving real budget.
- The confidence band is a rule of thumb for order counts, not a full statistical model.
- Decision support, not a guarantee.

## Run it

- **Locally:** open `index.html` in a browser.
- **GitHub Pages:** push the files, then Settings > Pages > deploy from the `main` branch.
- **Replit:** create a new HTML or static project, paste `index.html`, and deploy it as a static site.

## Develop

```
engine.js      rules engine (pure functions, no dependencies)
template.html  page and UI
build.js       inlines engine.js into template.html -> index.html
test.js        node test.js
```

```
node test.js && node build.js
```

## Contributing

Ideas welcome: new funnel stages (for example, click-to-WhatsApp reply time), other cost models, translations, and better stopping rules. Open an issue with a real example and the verdict you expected.

## Licence

MIT. See `LICENSE`.
