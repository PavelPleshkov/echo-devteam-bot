# Echo DevTeam Bot

[![CI](https://github.com/PavelPleshkov/echo-devteam-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/PavelPleshkov/echo-devteam-bot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

A Telegram bot for team 1-on-1 surveys. It guides an employee through a set of questions, lets them edit answers before sending, and delivers the report to the manager.

## Features

- Multi-step survey built with grammY conversations
- Answer editing via Telegram message edits, with a live-updating summary
- Report sent to the manager as a message, or as a `.txt` file if it exceeds the Telegram message length limit
- HTML escaping of user input, protection against outdated buttons, error handling for Telegram API and network failures

## Tech stack

Node.js, TypeScript, grammY, @grammyjs/conversations, Telegram Bot API

## Screenshots

1. **Start the survey** and answer the questions

   <img src="docs/screenshots/survey.png" alt="Survey flow" width="400">

2. **Review your answers** and edit them before sending

   <img src="docs/screenshots/review.png" alt="Summary with Send report and Cancel survey buttons" width="400">

3. **Send the report**: the manager receives the same summary, and the employee gets a confirmation

   <img src="docs/screenshots/finished.png" alt="Survey finished confirmation" width="200">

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
