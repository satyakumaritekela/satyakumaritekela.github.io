# satyakumaritekela.github.io

Portfolio site, served by GitHub Pages from the root of `master`. Plain HTML, CSS and JavaScript,
with nothing to install or build.

## Update the content

Edit [`data/profile.json`](data/profile.json). On github.com, open the file, click the pencil and
commit. The site updates a minute or two later.

| To change | Edit |
| --- | --- |
| Intro, links, email | `headline`, `about`, `links`, `email`, `contact` |
| A project | `projects`: `name`, `repo` (exact GitHub name), `year`, `summary`, `tags`, optional `live` address |
| A job | `experience`: `role`, `company`, `dates`, optional `place` and `highlights` |
| Skills, education, certifications | `skills`, `education`, `credentials` |
| Suggested searches on the map | `searchExamples` |
| A repository you don't want listed | add its name to `hiddenRepos` |

`keywords` on a project or job are extra words the map search should understand. They are not shown.

### Change the photo

Replace `images/photo.jpg` with a new square photo of the same name, at least 256 by 256 pixels.

Phone photos can contain the place they were taken. Remove that first: take a screenshot of the photo
and crop it, or run `exiftool -all= -overwrite_original images/photo.jpg`.

### Good to know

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

- `styles.css` holds every visual choice. The colours of both themes are at the top.
- `index.html` is the empty structure. Keep the `id`s, because the scripts fill them in.
- `app.js` fills the page, follows the scrolling, and runs the menu, theme and GitHub list.
- `map.js` draws and moves the map. `vectors.js` decides what sits near what.
- `theme.js` picks light or dark before the page appears.

### How the map works

Each project and job becomes a vector of its words: name, tags, keywords and text, with rare words
counting more. The angle between two vectors says how alike they are, and the map is laid out so that
alike things sit close together. A search becomes a vector too, and the closest names gather round the
cursor. It matches words, not meaning. Anything added to `profile.json` joins the map by itself.

Try a redesign on a branch, then merge it into `master` when you like it.

## Preview on your computer

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

The typeface is [Mona Sans](https://github.com/github/mona-sans), under the licence in `fonts/`.
