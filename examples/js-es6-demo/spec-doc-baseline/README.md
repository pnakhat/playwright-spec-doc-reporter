# Demo baseline for Behaviour Diff

This folder is the baseline that the demo's report compares against (`behaviourDiff.enabled` in
`playwright.config.js` picks up a `spec-doc-baseline/` folder automatically).

It was made with `npx playwright-spec-doc-reporter baseline save` from a real run of this suite, then
edited by hand to look like an older version of it, so the live report's **Changes** tab has
something to show:

- `guest can check out without an account` exists only here, so it shows as **removed**
- `user can remove item from cart` is missing here, so it shows as **new**
- `user can sort products by price` had a longer title, so it shows as **renamed**
- `complete checkout with one item` had one step worded differently and one step fewer
- the Product Detail screenshot carried a sale banner, so it **looks different**
- two manual results had the opposite outcome (one **broken**, one **fixed**)

In a real project you would commit a baseline saved from your main branch, or point
`behaviourDiff.baseline` at main's downloaded report.
