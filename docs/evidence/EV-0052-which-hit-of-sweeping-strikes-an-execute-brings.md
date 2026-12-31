# EV-0052: The second target's health decides which hit of Sweeping Strikes an Execute brings

- Claim: With Sweeping Strikes up, an Execute brings the copied hit (12723) when the second target is at or below 20%
  health, and the weapon strike (26654) when it is above.
- Sources: the Executes of 39 Warcraft Logs reports of TBC Classic and 35 of TBC Anniversary, under §Reports
- Game build: not recorded (the client build and hotfix are not in the logs)
- Date: 2022-06-01 to 2022-08-10 (Classic), 2026-02-19 to 2026-12-21 (Anniversary)
- Pull request: #579

## Method

1. Take each landed Execute (its damage event, 20647) with exactly one hit of Sweeping Strikes from 8 ms before it
   to 120 ms after it.
2. Leave it out if the warrior deals any other damage within 150 ms of it.
3. Fetch the hit with `includeResources`, which gives the second target's health after it. Add the hit's damage for the
   health before it.
4. Count an Execute that two reports hold once, and so its warrior. A warrior of two raids counts twice.

## Numbers

| Second target's health | Executes | Warriors | Copied hit (12723) | Weapon strike (26654) |
| ---------------------- | -------: | -------: | -----------------: | --------------------: |
| 0% to 19.5%            |       98 |       37 |                 98 |                     0 |
| 20.3% to 100%          |      311 |       73 |                  0 |                   311 |

- Classic and Anniversary agree: 55 copies and 143 strikes in the first, 43 and 168 in the second.
- No second target stood between 19.5% and 20.3%.
- None of the 409 hits crit, also after an Execute that did.

## Reports

13BNKMj8JGDWP67L, 1bYvwHpTaPqRrNAt, 1hgxRjJnX74f6DFk, 3VmDq6NxLcjAHMz7, 3cWq9bkxHaZwnPVC, 4DXyV1MZtNQanrTg,
73DJvQ2qLKNZc8n9, 7hT2qz9Jafktn6NM, 8F1wX9CWb36JBVdN, 8FXd7LjYtwP9V1yA, 8YvqVAQWzymxnt7G, 92bYcRp8WL6qm4yD,
97CYM8Nbw21g6ryA, 9zkKRXDWPA7r4J6a, A8hnfCNwpaHtZG1x, AV6RZ8GtTz4rJavY, AaR4YLNHtjG9wXZT, Ab4CnNHRBZFprGXg,
Ar8ZdCLJtDhkT1pB, BX6wR97jC1rNvxpZ, BgD9M6nzG2pytLhX, CFRA3ypbGDmZVxLh, FPJNKBqCfmgkc4rh, G7haxjnHgW8rfJyB,
GZpjbhP8TdFmKARH, HBvA7kKVNqp62FGc, Hrh79WVBqv4A1fGM, J9tw41MHvbqA8a3x, JQv9tHcYCTN741nR, KGFfvJn7H96jM1tg,
KMC1QRdPFGZyH3wx, LhnwVd2J91gjTkHP, N64QdGa3D8wfbTk9, NqV6cQBWPXn2h1br, PFbpZ8N3L4dKkDYf, PTFz62mytpMDfrv9,
PxKzZVLYqBC73QhJ, Q96HcryCzBN8qDhY, QRD6vYgxzGZq3jpm, QWCpYRKgVmHDM6Gr, T7ytMq8p6NcQkGj3, THCx2BXNzrq9kyA6,
TNGJg7pHYntvwxqr, TwcaJFzvmkbp2BP1, Vjkx6XFJgLWmA4vw, VpkqtbnMcDJy7WBP, WGpkv8yhFXgAPxLY, X2Lgp6VGmvd49M71,
XRQvfFjxhBqczG1a, XW9jCHv7GRmKMhAq, XkCNyp2zrMKTdnfG, aCYj2pkG3WKwRF4q, aMkbZjWmLJCrR7XB, cCvpjtYmdXrPkHq9,
cJpFrdn41qKLBWmN, gy92Qw8XtfDzhcJp, hPG4HnJwYC8VjWt9, k3qLgWQcX4ZV9fAv, kaW2AcvdMmqjgP8K, mgVDqLNf46cyjvdJ,
mhH8FajV1w7D9AbX, nCJ28zY41Mv6KPfT, nHy6z9NL1ZDRFdQk, pNaycxq7mtvR1Y3A, pwrRx3gbZHnqzK6t, qDWrVgCF71Htwka6,
qbHMdKQ2C3WL1Nzx, tGq7pCLfYmjnVgN4, thG1j72PxzHCrZan, v9HjXzpwR7dLGDKP, w76HpDCy9XkPtWRK, xMaJ8QFWq9rvRXmK,
yJQ3CYrdvMHbFZKz, yRnp67dA3jDr2gaZ.
