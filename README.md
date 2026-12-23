# Jenboro Gym & Spa — website

The Jenboro Gym & Spa website, built from the **Jenboro Gym & Spa — Website**
design made in Claude Design.

Pages: Home (`index.html`), Gym & Classes, Spa & Moroccan Bath, Packages &
Prices, Weekly Schedule, Gallery, and Contact & Booking.

Each page has both layouts from the design: the **desktop** one (1000 px and
wider) and the **mobile** one (phones and tablets). Everything that worked in
the design works on the site:

- English / አማርኛ switch (remembered from page to page)
- Mobile menu and the sticky Call · Telegram · Book bar
- Packages tabs (Gym / Spa / Combo)
- Schedule filters and the mobile day picker
- Gallery filters and the photo/video viewer
- Booking form with its progress bar and confirmation

It is a plain static site: no server or database needed.

## Look at it on your computer

Double-clicking `index.html` shows the pages, but the buttons, tabs and the
language switch need the page to be served. To do that:

```bash
npm run serve
```

Then open http://localhost:8080

## Put it online

Upload the whole folder (or just the `.html` files and `assets/`) to any static
host. Examples:

- **GitHub Pages**: repository *Settings → Pages → Deploy from a branch*, pick
  the branch and the `/ (root)` folder.
- **Netlify**: drag the folder onto https://app.netlify.com/drop

## Change the website

The design files in `design/` are the source. The pages in the root folder are
generated from them, so don't edit `index.html` and the other pages by hand.

1. Edit a file in `design/` — or export the project again from Claude Design
   and replace the files in `design/`.
2. Rebuild:

   ```bash
   npm install   # first time only
   npm run build
   ```

How the files map to pages:

| Page            | Desktop design            | Mobile design        |
| --------------- | ------------------------- | -------------------- |
| `index.html`    | `Main.dc.html`            | `HomeMobile.dc.html` |
| `gym.html`      | `GymDesktop.dc.html`      | `Gym.dc.html`        |
| `spa.html`      | `SpaDesktop.dc.html`      | `Spa.dc.html`        |
| `packages.html` | `PackagesDesktop.dc.html` | `Packages.dc.html`   |
| `schedule.html` | `ScheduleDesktop.dc.html` | `Schedule.dc.html`   |
| `gallery.html`  | `GalleryDesktop.dc.html`  | `Gallery.dc.html`    |
| `contact.html`  | `ContactDesktop.dc.html`  | `Contact.dc.html`    |

Shared parts: `DesktopNav`, `DesktopFooter`, `MobileHeader`, `MobileFooter`,
`StickyBar`. (`StyleGuide.dc.html` is kept for reference and is not a page.)

## Before launch: fill in the real details

The design still has placeholders, shown in [square brackets]:

- Phone number (`tel:+251900000000`, `[+251 9__ ___]`), Telegram (`https://t.me/`)
  and WhatsApp (`https://wa.me/`) links, TikTok/Instagram handles
- Address, opening hours, "Since [20__]", floor area
- Prices (`[ETB ___]`) and package details marked [confirm]
- Coach names, bios and photos; member reviews; partner logos
- Real photos and videos (the grey and blue boxes are photo placeholders)

**The booking form does not send anything yet.** It shows the confirmation
screen, as in the design, but the request goes nowhere. Before launch, connect
it to something (for example a form service, email, or a Telegram bot), or
point people to the phone and Telegram buttons.

## How it works

`tools/build.mjs` reads the design files and writes each page as finished
HTML, so the content shows up straight away and search engines can read it.
`assets/js/dc.js` (with the small Preact library) then makes the buttons,
tabs, filters and forms work in the browser.

## Sample photos

The photos in `assets/img/sample/` are stand-ins (CC BY 2.0, credited in
`photo-credits.html`), not real Jenboro coaches or rooms. Before launch, replace
them with Jenboro's own photos — keep the same file names and nothing else needs
to change — then remove `photo-credits.html` and the "Photo credits" footer links.
