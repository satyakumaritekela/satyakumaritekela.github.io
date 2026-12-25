# satyakumaritekela.github.io

Portfolio site, served by GitHub Pages from the root of `master`. Plain HTML, CSS and JavaScript,
with nothing to install or build.

## Update the content

Edit [`data/profile.json`](data/profile.json). On github.com, open the file, click the pencil and
commit. The site updates a minute or two later.

| To change | Edit |
| --- | --- |
| Intro text, main button, links, email | `headline`, `about`, `action`, `links`, `email` |
| A featured project | `projects`: `name`, `repo` (exact GitHub name), `year`, `summary`, `tags`, optional `live` address |
| Jobs, skills, education | `experience`, `skills`, `education` |
| Suggested searches | `searchExamples` |
| A repository you don't want listed | add its name to `hiddenRepos` |

- **New public repositories appear by themselves.** The page asks GitHub for them on each visit.
  Forks, archived repositories and this site are left out. Give a repository a description on GitHub
  and it shows here too.
- Remove a section's entries (`[]`) and the section disappears.
- Web addresses must start with `https://`.
- `profile.json` is public, and so is `hiddenRepos`. Don't name private repositories in it.
- If the page says its content didn't load, there is probably a missing comma or quote in
  `profile.json`.

The page title and the preview shown when the link is shared are in the `<head>` of `index.html`.

## Change the design

Content and style are separate, so a redesign never touches `profile.json`.

- `styles.css` holds every visual choice. Colours are at the top.
- `index.html` is the empty structure. Keep the `id`s, because `app.js` fills them in.
- `app.js` loads the content, the search and the GitHub list.
- New photo: replace `images/portrait.webp` and set `photo` in `profile.json`. The hero's sky and sea
  colours in `styles.css` are matched to the current photo, so adjust them too. Remove location data
  from phone photos before committing them.

Try a redesign on a branch, then merge it into `master` when you like it.

## Preview on your computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

The typeface is [Mona Sans](https://github.com/github/mona-sans), under the licence in `fonts/`.
