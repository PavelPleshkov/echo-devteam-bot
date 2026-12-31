# Echo DevTeam Bot

[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

A Telegram bot for team 1-on-1 surveys. It guides an employee through a set of questions, lets them edit answers before sending, and delivers the report to the manager.

## Screenshots

<p align="center">
  <img src="docs/screenshots/survey.png" alt="Survey flow" width="380">
  &nbsp;
  <img src="docs/screenshots/review.png" alt="Summary with Send report and Cancel survey buttons" width="380">
</p>

<p align="center"><i>Survey flow and review before sending</i></p>

After tapping **Send report**, the same summary is delivered to the manager, and the employee gets a confirmation:

<p align="center">
  <img src="docs/screenshots/finished.png" alt="Survey finished confirmation" width="190">
</p>

## Features

- Multi-step survey built with grammY conversations
- Answer editing via Telegram message edits, with a live-updating summary
- Report sent to the manager as a message, or as a `.txt` file if it exceeds the Telegram message length limit
- HTML escaping of user input, protection against outdated buttons, error handling for Telegram API and network failures

## Tech stack

Node.js, TypeScript, grammY, @grammyjs/conversations, Telegram Bot API

## Getting started

### Requirements

- Node.js 20+
- A Telegram bot token from [@BotFather](https://t.me/BotFather)

### Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

- `BOT_TOKEN`: your bot token from @BotFather
- `ADMIN_CHAT_ID`: the chat ID of the manager who receives reports (you can get it from [@userinfobot](https://t.me/userinfobot))

The manager must start the bot once (`/start`) before it can send them reports, because Telegram bots can't message users first.

### Run in development

```bash
npm run dev
```

### Run in production

```bash
npm run build
npm start
```

`npm run build` compiles TypeScript to `dist/`, and `npm start` runs the compiled bot with Node.js. Keep the process running with a process manager (for example, `pm2`) or a hosting platform of your choice.

## Commands

- `/start`: show the main menu
- `/info`: how the survey works
- `/cancel`: cancel the current survey

## Customizing questions

Survey questions are stored in `src/questions.json` as an array of strings. Edit them to fit your team; use `\n` for line breaks.

## Project structure

```
src/
├── index.ts         # bot setup, survey conversation, report delivery
└── questions.json   # survey questions
```

## Contributing

Issues and pull requests are welcome. If you use the bot in your team and have ideas for improvements, feel free to open an issue.

## License

[MIT](LICENSE)
