# Lessons

- A check that cannot fail proves nothing. For every new gate, run one controlled negative case (fault in, job must fail, restore) before trusting a green result.
- In Playwright, wait for `settled()` before filling forms (WebKit can fill before hydration), and block service workers when a test mocks requests with `page.route`.
- Windows Python writes CRLF in text mode: open files with `newline='\n'` when editing repo files.
