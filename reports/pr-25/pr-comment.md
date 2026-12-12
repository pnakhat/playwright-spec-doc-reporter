## 🎭 Test Report — `chore/playwright-1.65` · Run #136
commit `c663ec22`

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

> 🤖 **AI Analysis** (3 failures analysed) (0% confidence): AI analysis unavailable for this test. [View full analysis →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/pr-25/)

[📊 Full Report →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/pr-25/)