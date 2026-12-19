# Echo DevTeam Bot

A Telegram bot for team 1-on-1 surveys. It guides an employee through a set of questions, lets them edit answers before sending, and delivers the report to the manager.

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

### Run

```bash
npm run dev
```

## Commands

- `/start`: show the main menu
- `/info`: how the survey works
- `/cancel`: cancel the current survey

## Customizing questions

Survey questions are stored in `src/questions.json` as an array of strings. Edit them to fit your team; use `\n` for line breaks.
