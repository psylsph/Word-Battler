# Word Battler RPG

A Cyberpunk-themed, turn-based Word RPG where you battle enemies by forming words from a 4x4 grid. Built with Vanilla JavaScript, HTML, and CSS.

![Game Screenshot](https://via.placeholder.com/600x400?text=Word+Battler+RPG)

## Features
- **Turn-Based Combat**: Form words to deal damage. Longer words = more damage!
- **Progression System**: Defeat enemies to level up and face tougher opponents.
- **Cyberpunk Aesthetic**: Neon visuals, dark mode, and smooth animations.
- **PWA Support**: Installable on mobile devices with offline capabilities.
- **Massive Dictionary**: Includes ~148,000 valid English words.
- **Responsive Design**: Works perfectly on mobile and desktop.

## How to Play
1.  **Swipe** across letters or **Tap** them one-by-one to form a word.
2.  **Tap the last letter again** (or the word display) to submit your attack.
3.  Defeat the enemy before your HP runs out.
4.  Use the **Reshuffle (↻)** button if you get stuck (Costs a turn!).

## Local Development
This game requires a local server to run correctly (due to security restrictions with loading the dictionary file).

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/yourusername/word-battler.git
    cd word-battler
    ```

2.  **Run a local server**:
    *   **Python**: `python3 -m http.server 8080`
    *   **Node.js**: `npx http-server`
    *   **VS Code**: Use the "Live Server" extension.

3.  **Open in Browser**:
    Go to `http://localhost:8080`

## Testing
Run the automated Playwright tests:
```bash
npm install
npx playwright test
```

## Deployment (Netlify)

### Option 1: Drag & Drop (Easiest)
1.  Log in to [Netlify](https://www.netlify.com/).
2.  Go to your **Sites** dashboard.
3.  Drag your entire project folder (`Word-Battler`) into the "Drag and drop your site output folder here" area.
4.  Your game is live!

### Option 2: Git Integration (Recommended)
1.  Push this code to GitHub/GitLab/Bitbucket.
2.  Log in to Netlify and click **"Add new site"** -> **"Import an existing project"**.
3.  Select your repository.
4.  **Build Settings**:
    *   **Build Command**: (Leave empty)
    *   **Publish Directory**: `.` (Current directory)
5.  Click **Deploy**.

### Netlify Configuration (`netlify.toml`)
A `netlify.toml` file is included to ensure correct caching headers for the PWA and dictionary.
