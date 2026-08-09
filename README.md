# GOAT Cup Arcade

Minimal browser-based retro arcade soccer project built with Vite, JavaScript, and Phaser 3.

## Launch locally

1. Install [Node.js](https://nodejs.org/) (npm is included).
2. Open a terminal in this project folder.
3. Install dependencies:

   ```sh
   npm install
   ```

4. Start the development server:

   ```sh
   npm run dev
   ```

5. Open the local URL printed by Vite (normally `http://localhost:5173/`).

## Current prototype controls

Play in landscape orientation. On a phone, use the virtual joystick on the lower left and two equal-size diagonal action buttons on the lower right. The lower-left action button is PASS on offense and SWITCH on defense; the upper-right action button is SHOOT on offense and TACKLE on defense. If the phone is held in portrait orientation, the game asks you to rotate it.

For desktop development and testing:

- Move with the arrow keys or WASD.
- Tap Z for a ground pass. In a wide final-third channel, hold and release Z for a lifted cross; longer holds aim deeper across goal.
- Tap Space for a normal shot. Hold and release Space for a stronger low-rising Power Shot.
- Tackle with Shift or X while you do not possess the ball.
- Manually switch defenders with V.

Each team has four outfield players and one automatic goalkeeper. Walk into the ball to take possession. The controlled player dribbles automatically while moving. After an assisted pass, the intended receiver runs to the receiving point under AI control; human control stays with the passer until a Blue player actually controls the ball. Goalkeepers are never human-controlled.

Brief bumps and glancing contact do not steal the ball. A defender must maintain well-aligned physical pressure before a standing steal can knock the ball loose, giving the carrier time to turn, escape, pass, or shoot. Slide Tackle remains the stronger but foul-prone immediate option. On a Blue free kick, aim with the current movement control and press Pass or Shoot; the restart never kicks automatically.

The two large mobile buttons are equal in size and keep their diagonal layout. Tap PASS for a ground pass; hold and release it in a wide final-third channel for a near, central, or far lifted Cross. Tap SHOOT for a normal low shot; hold and release it for a faster Power Shot. A shared charge bar appears beneath the score while either action is held, and maximum charge takes about 1.1 seconds. During defense or loose-ball play, those same physical buttons become SWITCH and TACKLE. CPU defenders normally contain and build sustained pressure; they attempt Slide Tackles less often and primarily when an attacker is advancing toward their goal.

To create a production build, run:

```sh
npm run build
```

The production files are written to `dist/`.
