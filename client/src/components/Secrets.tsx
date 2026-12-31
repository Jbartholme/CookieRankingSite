import { OPEN_CATCH } from "./Eggs";
import { startRun } from "../gameBus";

// /secrets: the hidden guide to every Easter egg (linked from the tiny star in the footer and from the menu).

interface Egg {
  icon: string;
  title: string;
  how: string;
  where?: string;
}
const NEW_EGGS: Egg[] = [
  { icon: "🍔", title: "The menu", how: "Tap the little three-line tab on the left edge of any page.", where: "Pages, games, secret credits and the soup countdown, all in one place." },
  { icon: "🎭", title: "A riddle for the grown-ups", how: "Not in this list on purpose. Three cookies walk into a room. You may keep one, take one down the aisle and send one off for good. Name that game in three letters, add it after the slash in the address bar, and don't tell the kids where you found it.", where: "Nothing on the site links to it." },
  { icon: "🎮", title: "Konami code", how: "Type ↑ ↑ ↓ ↓ ← → ← → B A. On a phone: swipe up, up, down, down, left, right, left, right, then tap twice.", where: "It rains cookies, candy canes, stars, trees and snowflakes." },
  { icon: "🛷", title: "Santa flyover", how: "Tap the big page title 5 times, fast.", where: "Santa's sleigh flies across the page. Works on phones too." },
  { icon: "🕵️", title: "Santa sees you snooping", how: "Open the browser's developer tools and look at the console." },
  { icon: "🍪", title: "Gingerbread cursor", how: "On a computer, hold Shift and move the mouse.", where: "A gingerbread man takes over the cursor and leaves a sprinkle trail." },
  { icon: "✋", title: "Hands off", how: "Right-click any cookie.", where: "Grandpa has already called dibs." },
  { icon: "😋", title: "Bite marks", how: "Press and hold a cookie photo. Do it again. And again.", where: "Three bites and only crumbs are left. They come back when you reload." },
  { icon: "📜", title: "Real ingredients", how: "On a computer, point at a cookie's name.", where: "Read the real (fake) ingredient list." },
  { icon: "⛄", title: "Melting snowman", how: "Click the snowman in the header 10 times.", where: "He melts into a puddle, then builds himself back up." },
  { icon: "🎯", title: "Cookie Catch", how: "Open the menu and tap Cookie Catch, or tap the tiny cookie in the footer.", where: "Catch falling cookies on a plate. Golden ones are worth 5, dodge the coal. Your best score is saved on your device." },
  { icon: "🥣", title: "Soup countdown", how: "See it in the menu, or tap the soup bowl in the footer.", where: "It counts down to Christmas Eve and the French onion soup." },
  { icon: "🎄", title: "Holiday lines", how: "Visit on Christmas Eve, Christmas Day or after Christmas (Pacific time)." },
  { icon: "🔔", title: "Midnight on Christmas", how: "Be on the site when the clock hits midnight on Christmas (Pacific).", where: "Jingle Bells, a big Merry Christmas and a cookie shower." },
  { icon: "📳", title: "Shake to crumble", how: "On a phone, shake it.", where: "Every cookie falls off the page into a pile. Tap to put them back. On iPhone, turn on Shake & tilt in the footer first." },
  { icon: "🥛", title: "Tilt", how: "With Shake & tilt on, tilt your phone.", where: "Sprinkles and snow slide to the low side, and the glass of milk sloshes." },
  { icon: "🌌", title: "Midnight Santa", how: "Switch your phone or computer to dark mode.", where: "Stars come out, and every so often a tiny sleigh crosses the sky." },
  { icon: "🖨️", title: "Printing?", how: "Print any page and read the bottom." },
  { icon: "🌙", title: "Midnight Snacker", how: "Send or change your ballot between 11 PM and 3 AM Pacific.", where: "A bonus achievement." },
];
const OLDER_EGGS: Egg[] = [
  { icon: "🦌", title: "Sneaky reindeer", how: "Watch the header. The reindeer is after the cookie, but only while you aren't looking. Point at it and it hides." },
  { icon: "🌠", title: "Flying reindeer", how: "Scroll down past the header. A reindeer chases a cookie across the page. Swipe the cookie to bounce it." },
  { icon: "🐴", title: "Dala horses", how: "Little Swedish horses peek out from edges, steps and cookie photos. Count them." },
  { icon: "🎞️", title: "Secret credits", how: "Pick Secret credits in the menu, tap the tiny rolling pin in the footer, or type “bake” anywhere." },
  { icon: "🏃", title: "Reindeer Run", how: "Start it from the menu or the results page. Beginner, Normal and Insane modes, power-ups, and a family leaderboard for each mode." },
  { icon: "🏆", title: "Achievements", how: "Some ballots unlock secret achievements. See who has what on the Who unlocked what page." },
  { icon: "👯", title: "Cookie Twin and Cookie Grinch", how: "On the results page, see who shares 3 of your Top picks, and 3 of your Bottom picks." },
  { icon: "✨", title: "Sprinkles", how: "Pick one of Frankie's sprinkle cookies as a favorite." },
  { icon: "👑", title: "Crowns and coal", how: "Check who is #1 on each list, and who's in last place." },
];

function List({ eggs }: { eggs: Egg[] }) {
  return (
    <ul className="secret-list">
      {eggs.map((e) => (
        <li key={e.title} className="secret">
          <span className="secret-icon" aria-hidden="true">
            {e.icon}
          </span>
          <div>
            <h3>{e.title}</h3>
            <p>{e.how}</p>
            {e.where && <p className="muted">{e.where}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Secrets() {
  return (
    <>
      <header className="band">
        <div className="band-inner">
          <p className="eyebrow">
            <a className="band-link" href="/">
              &larr; Back to the Cookie Thing
            </a>
          </p>
          <h1>Shhh. Secrets.</h1>
          <p className="lede">You found the hidden page. Here&rsquo;s everything tucked into this site. Try them all, then act surprised when someone else finds one.</p>
        </div>
      </header>
      <main className="wrap secrets" id="main">
        <h2 className="group-title">Play now</h2>
        <div className="secret-games">
          <button type="button" className="btn" onClick={() => window.dispatchEvent(new Event(OPEN_CATCH))}>
            🎯 Cookie Catch
          </button>
          <button type="button" className="btn" onClick={startRun}>
            🦌 Reindeer Run
          </button>
        </div>
        <h2 className="group-title">New this week</h2>
        <List eggs={NEW_EGGS} />
        <h2 className="group-title">The originals</h2>
        <List eggs={OLDER_EGGS} />
        <p className="muted secrets-tip">Tip: add ?today=2026-12-24 to the address to see the Christmas Eve line early, or ?christmas=now to hear the midnight surprise.</p>
      </main>
      <footer className="foot">
        <a href="/">Back to the Cookie Thing</a>
        <p className="print-joke">Why are you printing this? Just eat the cookies.</p>
      </footer>
    </>
  );
}
