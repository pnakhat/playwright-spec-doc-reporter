## 🎭 Test Report · Run #150
commit `6a9db998`

| | Result |
|---|---|
| ✅ Passed | 74 |
| ❌ Failed | 3 |
| ⏭️ Skipped | 2 |
| 📊 Total | 79 |
| ⏱️ Duration | 21s |

### ❌ Failed Tests
- ❌ `Shopping Cart › Cart persists items after page refresh` — *Cart badge resets to 0 after hard refresh — session storage not persisted*
- ❌ `Authentication › Login error clears when user starts retyping` — *Error message persists even after the user clears the username field — no auto-dismiss*
- ❌ `Product Detail › Checkout cancel on step 2 returns to inventory` — *Cancel on step 2 navigates to /cart.html instead of /inventory.html — unexpected destination*

> 🤖 **AI Analysis** (3 failures analysed) (0% confidence): AI analysis unavailable for this test. [View full analysis →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/)

### 🔀 Behaviour changes

Compared with `spec-doc-baseline` (main @ release-1.5): 💥 1 broken · 🗑️ 1 removed · 🆕 1 new · ✏️ 1 renamed · 🔀 2 behaviour edit(s) · 🖼️ 2 visual change(s) · ✅ 1 fixed

⏳ **Awaiting review**

**Shopping Cart**
- **guest can check out without an account @regression** `chromium` — 🗑️ Removed
  - ⚠️ No test covers this behaviour any more
- **Cart persists items after page refresh** — 💥 Broken
- **user can remove item from cart @smoke** `chromium` — 🆕 New
- **user can sort products by price @regression** _(was “user can sort products by price low to high @regression”)_ `chromium` — ✏️ Renamed
- **Product images load correctly on inventory page** — ✅ Fixed

**Checkout Flow**
- **complete checkout with one item @smoke @critical** `chromium` — 🔀 Behaviours changed
  - ✏️ ~~User puts the first item to basket~~ → User adds the first item to cart
  - ➕ User fills in personal details
- **cancel checkout returns to inventory @regression** `chromium` — 🖼️ Looks different
  - 🖼️ scenario screenshot: 29% of the screen changed

**Product Detail**
- **back button on detail page returns to inventory @smoke** `chromium` — 🖼️ Looks different
  - 🖼️ scenario screenshot: 9% of the screen changed

[Review the changes with screenshots →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/#/changes)

<sub>To approve, open the **Changes** tab of the report, or run `npx playwright-spec-doc-reporter approve --by "Your Name" --hash 95f485eed7014cb5` and commit `spec-doc-approvals.json`.</sub>

[📊 Full Report →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/)