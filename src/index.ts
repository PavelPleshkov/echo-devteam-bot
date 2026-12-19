import "dotenv/config";
import { Bot, InlineKeyboard, GrammyError, HttpError, InputFile } from "grammy";
import { type Context } from "grammy";
import {
  type Conversation,
  type ConversationFlavor,
  conversations,
  createConversation,
} from "@grammyjs/conversations";
import questionsJson from "./questions.json";

if (
  !Array.isArray(questionsJson) ||
  questionsJson.length === 0 ||
  !questionsJson.every((q) => typeof q === "string" && q.trim())
) {
  throw new Error("src/questions.json must be a non-empty array of strings");
}

const token = process.env.BOT_TOKEN;
const adminChatId = process.env.ADMIN_CHAT_ID as string;

if (!token || !adminChatId) {
  throw new Error(
    "BOT_TOKEN or ADMIN_CHAT_ID is not set in the environment variables, check .env file",
  );
}

const bot = new Bot<ConversationFlavor<Context>>(token);

const questions: string[] = questionsJson;

type Answer = { messageId: number; text: string };

const startKeyboard = new InlineKeyboard()
  .text("1-on-1 Survey", "start_interview")
  .primary()
  .text("How to", "get_info");

/**
 * Prevent injection of HTML tags in the response
 * @param text - the text to prevent HTML injection
 * @returns the text with HTML special characters escaped
 */
function preventHTMLInjection(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Create a summary of the answers as a string
 * @param answers - the answers to create a summary of
 * @param ctx - the context of the message
 * @returns the summary of the answers with name and username
 */
function summary(answers: Answer[], ctx: Context): string {
  return (
    `<b>1-on-1</b>\n\n` +
    `<b>${preventHTMLInjection(ctx.from?.first_name || "user")}</b>` +
    (ctx.from?.last_name
      ? ` <b>${preventHTMLInjection(ctx.from?.last_name)}</b>`
      : "") +
    `\n` +
    (ctx.from?.username
      ? `<b>@${preventHTMLInjection(ctx.from?.username)}</b>`
      : `no username`) +
    `\n\n` +
    answers
      .map((answer, index) => {
        const question = preventHTMLInjection(questions[index]);
        return `<i>${index + 1}. ${question}</i>\n\n${preventHTMLInjection(answer.text)}`;
      })
      .join("\n\n")
  );
}

/**
 * Create a summary of the answers in a file
 * @param answers - the answers to create a summary of
 * @param ctx - the context of the message
 * @returns the summary of the answers in a file
 */
function summaryFile(answers: Answer[], ctx: Context) {
  const name = [ctx.from?.first_name, ctx.from?.last_name]
    .filter(Boolean)
    .join(" ");
  const username = ctx.from?.username ? `@${ctx.from.username}` : "no username";
  const body = answers
    .map(
      (answer, index) => `${index + 1}. ${questions[index]}\n\n${answer.text}`,
    )
    .join("\n\n");

  return new InputFile(
    Buffer.from(`1-on-1\n\n${name}\n${username}\n\n${body}`, "utf-8"),
    `1-on-1_${name}.txt`,
  );
}

/**
 * Delete temporary commands in the menu
 * @param chatId - the id of the chat to delete the commands from
 */
async function showDefaultCommandsInMenu(chatId: number) {
  await bot.api.deleteMyCommands({
    scope: { type: "chat", chat_id: chatId },
  });
}

/**
 * Start the interview. Survey conversation: asks the questions, handles answer edits and sends the report
 * @param conversation - the conversation to start
 * @param ctx - the context of the message
 */
async function interview(conversation: Conversation, ctx: Context) {
  await ctx.api.setMyCommands(
    [
      {
        command: "cancel",
        description: `Tap here to stop the survey. Current answers will be lost`,
      },
    ],
    { scope: { type: "chat", chat_id: ctx.chat!.id } },
  );

  const answers: Answer[] = [];
  const messagesWithActiveButtons = new Set<number>();
  const cancelKeyboard = new InlineKeyboard()
    .text("Cancel survey", "cancel_survey")
    .danger();
  const cancellationMessage =
    "<b>Survey cancelled</b>\nYour previous answers have been discarded";

  for (const [index, question] of questions.entries()) {
    await ctx.reply(`<i>${index + 1}. ${preventHTMLInjection(question)}</i>`, {
      parse_mode: "HTML",
    });

    // Wait for a new answer to the current question.
    while (true) {
      // Wait for the next event/update: text, edit, button press, sticker, etc.
      // answerWaitCtx is the context of that event/update (raw data in answerWaitCtx.update)
      const answerWaitCtx = await conversation.wait();

      if (answerWaitCtx.editedMessage?.text) {
        const editedIndex = answers.findIndex(
          (answer) =>
            answer.messageId === answerWaitCtx.editedMessage?.message_id,
        );
        const editedText = answerWaitCtx.editedMessage.text.trim();

        if (
          editedIndex >= 0 &&
          editedText &&
          editedText !== answers[editedIndex].text
        ) {
          answers[editedIndex].text = editedText;
          await ctx.reply(
            `Answer ${editedIndex + 1} updated.\nNow please answer the current question <b>${index + 1}/${questions.length}</b>`,
            { parse_mode: "HTML" },
          );
        }

        // Stay on the current question: an edit doesn't count as an answer
        continue;
      }

      if (
        answerWaitCtx.callbackQuery?.data === "cancel_survey" ||
        answerWaitCtx.callbackQuery?.data === "send_report"
      ) {
        const pressedId = answerWaitCtx.callbackQuery.message?.message_id;

        if (
          pressedId === undefined ||
          !messagesWithActiveButtons.has(pressedId)
        ) {
          await answerWaitCtx.answerCallbackQuery({
            text: "This button is no longer active.\nUse buttons in the current survey or main menu",
            show_alert: true,
          });

          continue;
        }

        await answerWaitCtx.answerCallbackQuery();
        await showDefaultCommandsInMenu(ctx.chat!.id);
        await ctx.reply(cancellationMessage, {
          parse_mode: "HTML",
          reply_markup: startKeyboard,
        });

        // End the conversation. Answers are not sent to the manager.
        return;
      }

      const askForTextAnswerMessage = `Please send a text answer to the current question <b>${index + 1}/${questions.length}</b>\n\nOr tap <b>[Cancel survey]</b>. Your current answers will be lost`;

      if (answerWaitCtx.callbackQuery) {
        await answerWaitCtx.answerCallbackQuery();

        const rejected = await ctx.reply(askForTextAnswerMessage, {
          parse_mode: "HTML",
          reply_markup: cancelKeyboard,
        });

        messagesWithActiveButtons.add(rejected.message_id);

        continue;
      }

      const text = answerWaitCtx.msg?.text?.trim();

      if (!text) {
        const rejected = await ctx.reply(askForTextAnswerMessage, {
          parse_mode: "HTML",
          reply_markup: cancelKeyboard,
        });

        messagesWithActiveButtons.add(rejected.message_id);

        continue;
      }

      // Exit the entire survey.
      if (text === "/cancel") {
        await showDefaultCommandsInMenu(ctx.chat!.id);
        await ctx.reply(cancellationMessage, {
          parse_mode: "HTML",
          reply_markup: startKeyboard,
        });

        return;
      }

      if (text.startsWith("/")) {
        const rejected = await ctx.reply(
          `The survey is in progress\n\nSend a text answer to the current question <b>${index + 1}/${questions.length}</b>\n\nOr tap <b>[Cancel survey]</b>. Your current answers will be lost`,
          {
            parse_mode: "HTML",
            reply_markup: cancelKeyboard,
          },
        );

        messagesWithActiveButtons.add(rejected.message_id);

        continue;
      }

      answers.push({ messageId: answerWaitCtx.msg!.message_id, text });

      break;
    }
  }

  const reviewKeyboard = new InlineKeyboard()
    .text("Send report", "send_report")
    .primary()
    .text("Cancel survey", "cancel_survey")
    .danger();

  const reviewHint = `Check your answers\n\nTo change any specific answer, tap and hold (or right-click on desktop) your original message with that answer and select Edit\nThe report will be updated automatically\n\nThen tap <b>[Send report]</b>\n\nOr tap <b>[Cancel survey]</b> to discard your answers`;

  // Telegram limits messages to 4096 characters; longer reports are sent as a .txt file
  const lengthReportBoundary = 4000;

  /**
   * Send the employee summary
   * @returns the summary message
   */
  async function sendEmployeeSummary() {
    const report = summary(answers, ctx);

    if (report.length <= lengthReportBoundary) {
      return ctx.reply(report, {
        parse_mode: "HTML",
        reply_markup: reviewKeyboard,
      });
    }

    return ctx.replyWithDocument(summaryFile(answers, ctx), {
      caption:
        `1-on-1 report\n\n` +
        `<b>${preventHTMLInjection(ctx.from?.first_name || "user")}</b>` +
        (ctx.from?.last_name
          ? ` <b>${preventHTMLInjection(ctx.from?.last_name)}</b>`
          : "") +
        `\n` +
        `<b>@${preventHTMLInjection(ctx.from?.username || "no username")}</b>`,
      parse_mode: "HTML",
      reply_markup: reviewKeyboard,
    });
  }

  await ctx.reply(reviewHint, { parse_mode: "HTML" });

  let summaryMessage = await sendEmployeeSummary();

  messagesWithActiveButtons.add(summaryMessage.message_id);

  // Wait for an edit, send, or cancel. The survey is no longer asking new questions.
  while (true) {
    const reviewWaitCtx = await conversation.wait();

    if (reviewWaitCtx.editedMessage?.text) {
      const editedIndex = answers.findIndex(
        (answer) =>
          answer.messageId === reviewWaitCtx.editedMessage?.message_id,
      );

      const editedText = reviewWaitCtx.editedMessage.text.trim();

      if (
        editedIndex >= 0 &&
        editedText &&
        editedText !== answers[editedIndex].text
      ) {
        answers[editedIndex].text = editedText;

        const report = summary(answers, ctx);

        if (
          report.length <= lengthReportBoundary &&
          !("document" in summaryMessage)
        ) {
          await ctx.api.editMessageText(
            summaryMessage.chat.id,
            summaryMessage.message_id,
            report,
            { parse_mode: "HTML", reply_markup: reviewKeyboard },
          );
        } else {
          messagesWithActiveButtons.delete(summaryMessage.message_id);

          try {
            await ctx.api.deleteMessage(
              summaryMessage.chat.id,
              summaryMessage.message_id,
            );
          } catch (error) {
            console.error("Could not delete the old summary:", error);
          }

          summaryMessage = await sendEmployeeSummary();
          messagesWithActiveButtons.add(summaryMessage.message_id);
        }
      }

      continue;
    }

    if (reviewWaitCtx.callbackQuery) {
      const data = reviewWaitCtx.callbackQuery.data;
      const pressedId = reviewWaitCtx.callbackQuery.message?.message_id;
      const isSurveyButton = data === "send_report" || data === "cancel_survey";

      if (
        isSurveyButton &&
        (pressedId === undefined || !messagesWithActiveButtons.has(pressedId))
      ) {
        await reviewWaitCtx.answerCallbackQuery({
          text: "This button is no longer active.\nUse buttons in the current survey or menu",
          show_alert: true,
        });

        continue;
      }
    }

    if (reviewWaitCtx.callbackQuery?.data === "send_report") {
      await reviewWaitCtx.answerCallbackQuery();

      try {
        const report = summary(answers, ctx);

        if (report.length <= lengthReportBoundary) {
          await ctx.api.sendMessage(adminChatId, report, {
            parse_mode: "HTML",
          });
        } else {
          await ctx.api.sendDocument(adminChatId, summaryFile(answers, ctx), {
            caption:
              `1-on-1 report\n\n` +
              `<b>${preventHTMLInjection(ctx.from?.first_name || "user")}</b>` +
              (ctx.from?.last_name
                ? ` <b>${preventHTMLInjection(ctx.from?.last_name)}</b>`
                : "") +
              `\n` +
              `<b>@${preventHTMLInjection(ctx.from?.username || "no username")}</b>`,
            parse_mode: "HTML",
          });
        }
      } catch (error) {
        console.error("Error sending message to admin(manager):", error);
        await ctx.reply(
          "<b>Error!</b> Failed to send the report to the manager. Please try again later.",
          { parse_mode: "HTML" },
        );

        continue;
      }

      await showDefaultCommandsInMenu(ctx.chat!.id);

      await ctx.reply(
        "<b>Thank you!</b> Your answers have been sent\n\nThe survey is successfully finished",
        {
          parse_mode: "HTML",
        },
      );

      return;
    }

    if (reviewWaitCtx.callbackQuery?.data === "cancel_survey") {
      await reviewWaitCtx.answerCallbackQuery();
      await showDefaultCommandsInMenu(ctx.chat!.id);
      await ctx.reply(cancellationMessage, {
        parse_mode: "HTML",
        reply_markup: startKeyboard,
      });

      return;
    }

    if (reviewWaitCtx.callbackQuery) await reviewWaitCtx.answerCallbackQuery();

    if (reviewWaitCtx.msg?.text?.trim() === "/cancel") {
      await showDefaultCommandsInMenu(ctx.chat!.id);
      await ctx.reply(cancellationMessage, {
        parse_mode: "HTML",
        reply_markup: startKeyboard,
      });

      return;
    }

    const hintMessage = await ctx.reply(reviewHint, {
      parse_mode: "HTML",
      reply_markup: reviewKeyboard,
    });
    messagesWithActiveButtons.add(hintMessage.message_id);
  }
}

bot.use(conversations());

bot.use(createConversation(interview));

bot.command("start", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);
  await ctx.reply(
    `Hi <b>${preventHTMLInjection(ctx.from?.first_name || "user")}</b>,\n\n` +
      `I'm the Echo DevTeam Bot and I'm here to help you complete your 1-on-1 survey!\n\n` +
      `Tap one of the buttons below`,
    { parse_mode: "HTML", reply_markup: startKeyboard },
  );
});

bot.command("cancel", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);
  await ctx.reply("No survey is in progress.\n\nTap a button below to start", {
    parse_mode: "HTML",
    reply_markup: startKeyboard,
  });
});

bot.callbackQuery("start_interview", async (ctx) => {
  // Remove the loading indicator from the button
  await ctx.answerCallbackQuery();
  await ctx.reply(
    `Let's start 1-on-1\n\nPlease answer the following ${questions.length} questions\n\n*<i>You can edit your answers any time until you send the report</i>`,
    {
      parse_mode: "HTML",
    },
  );

  await ctx.conversation.enter("interview");
});

const info =
  `To start the 1-on-1 survey, tap <b>[1-on-1 Survey]</b> and answer the questions\n\n` +
  `After the last question, you'll get a summary with your Telegram name, username and answers\n\n` +
  `You can change your answers any time until you send the report.\n` +
  `To change any specific answer, tap and hold (or right-click on desktop) your original message with that answer and select Edit\n\n` +
  `<b><u>Warning:</u></b>\nYou won't be able to edit your answers after sending the report\n\n` +
  `Tap <b>[Send report]</b> under the summary message to send it to the manager\n\n` +
  `Use <b>menu - cancel</b>, or tap <b>[Cancel survey]</b> under the summary to discard your answers and leave the survey any time until you send the report`;

bot.command("info", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);
  await ctx.reply(info, {
    parse_mode: "HTML",
  });
});

bot.callbackQuery("get_info", async (ctx) => {
  await ctx.answerCallbackQuery();
  await ctx.reply(info, { parse_mode: "HTML", reply_markup: startKeyboard });
});

bot.callbackQuery(["send_report", "cancel_survey"], async (ctx) => {
  await ctx.answerCallbackQuery({
    text: "This button is no longer active.\nUse main menu",
    show_alert: true,
  });
});

bot.on("message", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);
  await ctx.reply(
    `Got your message!\n<blockquote expandable>${preventHTMLInjection(ctx.msg.text || "no text")}</blockquote>\n\nI see...\nBut let's focus on the survey 🙃\nUse <b>menu - start</b> or buttons below, please:`,
    { parse_mode: "HTML", reply_markup: startKeyboard },
  );
});

bot.catch((err) => {
  const from = err.ctx.from;

  console.error("Bot error", {
    updateId: err.ctx.update.update_id,
    userId: from?.id,
    username: from?.username,
  });

  const e = err.error;

  if (e instanceof GrammyError) {
    console.error(
      "Telegram rejected the request:",
      e.method,
      e.error_code,
      e.description,
    );
  } else if (e instanceof HttpError) {
    console.error("Could not reach Telegram:", e);
  } else {
    console.error("Unexpected error:", e);
  }
});

bot.start({
  onStart: async (info) => {
    console.log(`Bot @${info.username} has started`);
    await bot.api.setMyCommands([
      { command: "start", description: "Tap here to start" },
      { command: "info", description: "Tap here to get info" },
    ]);
    await showDefaultCommandsInMenu(Number(adminChatId));
    await bot.api.sendMessage(adminChatId, `ON AIR`);
  },
});
