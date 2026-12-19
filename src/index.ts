import "dotenv/config";
import { Bot, InlineKeyboard, GrammyError, HttpError, InputFile } from "grammy";
import { type Context } from "grammy";
import {
  type Conversation,
  type ConversationFlavor,
  conversations,
  createConversation,
} from "@grammyjs/conversations";
// import questionsJson from "./questions.json";

// if (
//   !Array.isArray(questionsJson) ||
//   questionsJson.length === 0 ||
//   !questionsJson.every((q) => typeof q === "string" && q.trim())
// ) {
//   throw new Error("src/questions.json must be a non-empty array of strings");
// }

const token = process.env.BOT_TOKEN;
const adminChatId = process.env.ADMIN_CHAT_ID as string;

if (!token || !adminChatId) {
  throw new Error(
    "BOT_TOKEN or ADMIN_CHAT_ID is not set in the environment variables, check .env file",
  );
}

const bot = new Bot<ConversationFlavor<Context>>(token);

// const questions: string[] = questionsJson;
const questions: string[] = [
  `How are things going on the project overall?`,
  `Are you coping with the workload on your project(s)?`,
  `Is there any interesting news?\n(For example, team expansion, feedback received, interesting use of AI or other new technologies, a cool feature you built, etc.)`,
  `Is there anything that worries you on the project?\n(A conflict, technical or communication issues, someone was let go, etc.)`,
  `How exactly do you use AI on the project or outside it (in a work context)?\nPlease give a detailed answer`,
  `Is the interaction with your mentor / mentee comfortable? How is it going?`,
  `How do you feel about working at the company?`,
  `Any other information you consider important`,
  `Is there anything I, as your manager, can help with?`,
];

// const questions: string[] = [
//   `Как дела на проекте в целом?`,
//   `Справляетесь ли вы с нагрузкой на вашем(их) проекте(ах)?`,
//   `Есть ли там какие-либо интересные новости?\n(Например, расширение команды, получение фидбэка, интересное использование AI и других новых технологий, или же вы разработали крутую фичу и т.д.)`,
//   `Есть ли что-то, что вас беспокоит на проекте?\n(У вас произошел конфликт, технические проблемы или проблемы с коммуникацией, кого-то уволили и т.д.)`,
//   `Как именно вы используете ИИ в рамках проекта или вне проекта (имеется ввиду рабочий контекст)?\n!Развернутый ответ!`,
//   `Комфортное ли взаимодействие с вашим ментором / менти? Как успехи в работе?`,
//   `Как ощущается работа в компании?`,
//   `Любая другая информация, важная на ваш взгляд`,
//   `Есть ли что-то, с чем я, как менеджер, могу помочь?`,
// ];

type Answer = { messageId: number; text: string };

/**
 * keyboards under the messages, added to the reply_markup field
 * "1-on-1 Survey" and "How to" - button text, "start_interview" and "get_info" - button callback_data
 */
const startKeyboard = new InlineKeyboard()
  .text("1-on-1 Survey", "start_interview")
  .primary()
  .text("How to", "get_info");

/**
 * Prevent injection of HTML tags in the response
 * @param text - the text to prevent HTML injection
 * @returns the text with HTML tags escaped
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
 * @returns
 */
async function showDefaultCommandsInMenu(chatId: number) {
  await bot.api.deleteMyCommands({
    scope: { type: "chat", chat_id: chatId },
  });
}

/**
 * Start the interview
 * @param conversation - the conversation to start
 * @param ctx - the context of the message
 * @returns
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
  // conversation останавливает этот диалог и ждёт следующее событие от человека.
  // ctx — событие входа в опрос, то есть нажатие кнопки «1-on-1 Survey».
  // Пока не вызван wait(), ctx.reply пишет в чат этого нажатия, ctx.from — этот человек,
  // ctx.api — клиент Bot API и может писать уже в другой чат, менеджеру.

  // Свой массив на каждый запуск. Ответы одного прохождения. messageId — номер пузыря в Telegram, text — исходный ответ.
  const answers: Answer[] = [];

  // Номера сообщений этого прохождения, под которыми кнопки ещё действуют.
  const messagesWithActiveButtons = new Set<number>();

  // text() задаёт надпись и скрытую метку. danger() красит последнюю добавленную кнопку.
  // reply_markup ниже прикрепит её к сообщению.
  const cancelKeyboard = new InlineKeyboard()
    .text("Cancel survey", "cancel_survey")
    .danger();

  const cancellationMessage =
    "<b>Survey cancelled</b>\nYour previous answers have been discarded";

  for (const [index, question] of questions.entries()) {
    // Отправляем текст вопроса сотруднику.
    // parse_mode: "HTML" включает теги, поэтому вопрос уже пропущен через preventHTMLInjection.
    await ctx.reply(`<i>${index + 1}. ${preventHTMLInjection(question)}</i>`, {
      parse_mode: "HTML",
    });

    // Крутимся, пока не получим именно новый ответ на этот вопрос. Правки старых сообщений его не заменяют.
    while (true) {
      // wait() принимает что угодно: текст, правку, кнопку, стикер.
      // answerWaitCtx — новый Context этого события. Сырой пакет Telegram лежит в answerWaitCtx.update.
      const answerWaitCtx = await conversation.wait();

      // Человек нажал «Редактировать» у своего старого сообщения.
      // editedMessage есть только у такой правки. ?. не читает text, если правки не было.
      // message_id остаётся номером того же пузыря, text — уже новый текст.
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

        // Вопрос не меняется: правка не считается ответом на текущий вопрос.
        continue;
      }

      // callbackQuery — нажатие inline-кнопки. data — её скрытая метка.
      // answerCallbackQuery() гасит индикатор загрузки именно на этом нажатии.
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

        // return заканчивает диалог. Ответы менеджеру не отправляются.
        return;
      }

      const askForTextAnswerMessage = `Please send a text answer to the current question <b>${index + 1}/${questions.length}</b>\n\nOr tap <b>[Cancel survey]</b>. Your current answers will be lost`;

      // Нажатие inline-кнопки. callbackQuery — само нажатие.
      // answerCallbackQuery() гасит индикатор загрузки на кнопке.
      if (answerWaitCtx.callbackQuery) {
        await answerWaitCtx.answerCallbackQuery();

        const rejected = await ctx.reply(askForTextAnswerMessage, {
          parse_mode: "HTML",
          reply_markup: cancelKeyboard,
        });
        messagesWithActiveButtons.add(rejected.message_id);
        // await ctx.reply(askForTextAnswerMessage, {
        //   parse_mode: "HTML",
        //   reply_markup: cancelKeyboard,
        // });

        continue;
      }

      // msg смотрит сначала новое message, потом editedMessage.
      // Правка уже обработана выше, поэтому здесь это новое сообщение.
      // У стикера и фото text нет.
      const text = answerWaitCtx.msg?.text?.trim();
      if (!text) {
        const rejected = await ctx.reply(askForTextAnswerMessage, {
          parse_mode: "HTML",
          reply_markup: cancelKeyboard,
        });
        messagesWithActiveButtons.add(rejected.message_id);
        // await ctx.reply(askForTextAnswerMessage, {
        //   parse_mode: "HTML",
        //   reply_markup: cancelKeyboard,
        // });

        continue;
      }

      // Выход из всего опроса. reply_markup прикрепляет клавиатуру с кнопкой старта.
      // return заканчивает функцию, и плагин забывает диалог. Отчёт не отправляется.
      if (text === "/cancel") {
        await showDefaultCommandsInMenu(ctx.chat!.id);

        await ctx.reply(cancellationMessage, {
          parse_mode: "HTML",
          reply_markup: startKeyboard,
        });

        return;
      }

      // Другая команда не записывается. Тот же вопрос задан, ждём обычный текст.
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

      // Знак ! подтверждает TypeScript, что msg есть: text прочитан из него.
      // В массив кладётся исходный текст, без экранирования.
      answers.push({ messageId: answerWaitCtx.msg!.message_id, text });
      break;
    }
  }

  // Второй аргумент text() — скрытая метка. Позже она придёт в callbackQuery.data.
  const reviewKeyboard = new InlineKeyboard()
    .text("Send report", "send_report")
    .primary()
    .text("Cancel survey", "cancel_survey")
    .danger();
  // const sendKeyboard = new InlineKeyboard()
  //   .text("Send report", "send_report")
  //   .primary();

  // const reviewHint = `Check your answers. You can change them by editing your messages.\n\nThen tap <b>[Send report]</b>\n\nOr tap <b>[Cancel survey]</b> to discard your answers`;
  const reviewHint = `Check your answers\n\nTo change any specific answer, tap and hold (or right-click on desktop) your original message with that answer and select Edit\nThe report will be updated automatically\n\nThen tap <b>[Send report]</b>\n\nOr tap <b>[Cancel survey]</b> to discard your answers`;

  const lengthReportBoundary = 4000; //4000 to get a report as a message or 20 to get as afile

  async function sendEmployeeSummary() {
    const report = summary(answers, ctx);

    if (report.length <= lengthReportBoundary) {
      return ctx.reply(report, {
        parse_mode: "HTML",
        reply_markup: reviewKeyboard,
      });
    }

    return ctx.replyWithDocument(summaryFile(answers, ctx), {
      // caption: "The summary is in this file.",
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

  // Обычный новый текст перед сводкой
  await ctx.reply(reviewHint, { parse_mode: "HTML" });

  // Показываем сводку и кнопку. Менеджеру пока ничего не уходит.
  // reply возвращает Message: chat.id — чат сотрудника, message_id — номер этой сводки.
  // const summaryMessage = await ctx.reply(summary(answers, ctx), {
  //   parse_mode: "HTML",
  //   reply_markup: reviewKeyboard,
  // });
  let summaryMessage = await sendEmployeeSummary();

  // // Номера сообщений этого прохождения, под которыми кнопки ещё действуют.
  // // Сначала здесь только сводка. message_id — её номер в Telegram.
  // const messagesWithActiveButtons = new Set<number>([
  //   summaryMessage.message_id,
  // ]);

  // Сводка этого прохождения тоже получает действующие кнопки.
  messagesWithActiveButtons.add(summaryMessage.message_id);

  // Ждём правку, отправку или отмену. Опрос уже не задаёт новые вопросы.
  while (true) {
    const reviewWaitCtx = await conversation.wait();

    // Правка своего ответа: обновляем массив и тот же пузырь сводки, без нового сообщения.
    // editMessageText меняет сообщение бота. Ему нужны чат и номер сводки.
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

    // Кнопка не из текущей сводки и не из новой подсказки. Отчёт не отправляем.
    // Старые Send report и Cancel survey отчёт не отправляют.
    // How to и 1-on-1 Survey здесь не отклоняем: их обрабатывает ветка ниже.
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

    // data совпадает со скрытой меткой кнопки "send_report".
    // Отчёт собирается только здесь. summary экранирует ответы при сборке HTML.
    // ctx.from — человек, который начинал опрос.
    if (reviewWaitCtx.callbackQuery?.data === "send_report") {
      await reviewWaitCtx.answerCallbackQuery();

      try {
        // sendMessage пишет по явному id. adminChatId — чат менеджера, не чат сотрудника.
        // await ctx.api.sendMessage(adminChatId, summary(answers, ctx), {
        //   parse_mode: "HTML",
        // });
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
        // Ошибка отправки не заканчивает диалог: кнопку можно нажать снова.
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

    // Та же метка, что на кнопке под вопросами. Контекст здесь уже reviewWaitCtx:
    // это событие экрана сводки, не событие ответа на вопрос.
    if (reviewWaitCtx.callbackQuery?.data === "cancel_survey") {
      await reviewWaitCtx.answerCallbackQuery();

      await showDefaultCommandsInMenu(ctx.chat!.id);

      await ctx.reply(cancellationMessage, {
        parse_mode: "HTML",
        reply_markup: startKeyboard,
      });

      return;
    }

    // Чужая кнопка. Достаточно убрать индикатор загрузки и снова ждать.
    if (reviewWaitCtx.callbackQuery) await reviewWaitCtx.answerCallbackQuery();

    if (reviewWaitCtx.msg?.text?.trim() === "/cancel") {
      await showDefaultCommandsInMenu(ctx.chat!.id);

      await ctx.reply(cancellationMessage, {
        parse_mode: "HTML",
        reply_markup: startKeyboard,
      });

      return;
    }

    // Обычный новый текст на экране сводки ответом не становится.
    // Новая подсказка снова получает кнопки. Без этого нажатие под ней
    // попало бы в проверку выше и было бы отклонено.
    const hintMessage = await ctx.reply(reviewHint, {
      parse_mode: "HTML",
      reply_markup: reviewKeyboard,
    });
    messagesWithActiveButtons.add(hintMessage.message_id);
  }
}

bot.use(conversations());

bot.use(createConversation(interview));

// bot.command("1on1", async (ctx) => {
//   await ctx.conversation.enter("interview");
// });

// bot.api.sendMessage(adminChatId, `First message from bot`);

// bot.command("start", async (ctx) => {
//   await ctx.reply(
//     `Hi ${ctx.from?.first_name || ctx.from?.username || "user"},\nI'm the Echo DevTeam Bot and I'm here to help you to pass 1-on-1 in easy way!\nPress\n\n/1on1`,
//   );
// });

bot.command("start", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);

  await ctx.reply(
    `Hi <b>${preventHTMLInjection(ctx.from?.first_name || "user")}</b>,\n\n` +
      `I'm the Echo DevTeam Bot and I'm here to help you complete your 1-on-1 survey!\n\n` +
      `Tap one of the buttons below`,
    { parse_mode: "HTML", reply_markup: startKeyboard }, // Прикрепляем кнопки к сообщению
  );
});

bot.command("cancel", async (ctx) => {
  await showDefaultCommandsInMenu(ctx.chat!.id);

  await ctx.reply("No survey is in progress.\n\nTap a button below to start", {
    parse_mode: "HTML",
    reply_markup: startKeyboard,
  });
});

// 5. Обработчик нажатия на кнопку "start_interview"
bot.callbackQuery("start_interview", async (ctx) => {
  // ВАЖНО: Всегда отвечайте на callbackQuery, чтобы у пользователя пропала анимация загрузки на кнопке
  await ctx.answerCallbackQuery();

  await ctx.reply(
    `Let's start 1-on-1\n\nPlease answer the following ${questions.length} questions\n\n*<i>You can edit your answers any time until you send the report</i>`,
    {
      parse_mode: "HTML",
    },
  );

  // Запускаем наш диалог опроса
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

  // const info =
  //   `To start the 1-on-1 survey, tap <b>[1-on-1 Survey]</b> and answer the questions\n\n` +
  //   `After the last question, you'll get a summary with your Telegram name, username and answers\n` +
  //   `You can change your answers by editing your messages any time until you send the report\n\n` +
  //   `Tap <b>[Send report]</b> under the summary message to send it to the manager\n\n` +
  //   `Use <b>menu - cancel</b>, or tap <b>[Cancel survey]</b> under the summary to discard your answers and leave the survey any time until you send the report`;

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
    // text: err.ctx.msg?.text,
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
