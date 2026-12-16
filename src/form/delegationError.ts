type Translate = (en: string, ru: string) => string;

// The popup never displays arbitrary backend or browser exception text.
export function explainDelegation(message: string, t: Translate) {
  const [reason, http, code, requestId] = message.split("|");
  const status = /^[1-5]\d{2}$/.test(reason) ? reason : http;
  const diagnostic = [
    /^[1-5]\d{2}$/.test(status) ? "HTTP " + status : "",
    /^0x[0-9a-f]{8}$/i.test(code) ? code : "",
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId)
      ? "Request ID " + requestId
      : "",
  ]
    .filter(Boolean)
    .join(" · ")
    .replace(" · Request ID ", "\nRequest ID ");
  const describe = () => {
    switch (reason) {
      case "DIRTY":
        return t(
          "Save or discard your changes first.",
          "Сначала сохраните или отмените изменения формы.",
        );
      case "DISCONNECTED":
        return t(
          "The source tab or session changed. Reopen the menu on the Dynamics tab.",
          "Вкладка или сеанс изменились. Откройте меню заново на вкладке Dynamics.",
        );
      case "WORKER":
        return t(
          "Chrome could not reach Workbench. Reload the extension and the Dynamics tab.",
          "Chrome не получил ответ от Workbench. Перезагрузите расширение и вкладку Dynamics.",
        );
      case "SESSION":
        return t(
          "Chrome could not store the session. Reload Workbench.",
          "Chrome не смог сохранить режим для вкладки. Перезагрузите Workbench.",
        );
      case "BUSY":
        return t(
          "Another session is active or starting. Reopen the menu.",
          "Режим уже активен или включается. Откройте меню заново.",
        );
      case "INVALID_USER":
      case "DISABLED":
        return t(
          "This user is unavailable. Choose another active user.",
          "Пользователь недоступен. Выберите другую активную учётную запись.",
        );
      case "PRIVILEGE":
        return t(
          "Dataverse reports a delegation privilege error. Ask your administrator to check prvActOnBehalfOfAnotherUser on your account.",
          "Dataverse сообщил об ошибке права делегирования. Попросите администратора проверить у вашей учётной записи право prvActOnBehalfOfAnotherUser.",
        );
      case "NO_IDENTITY":
        return t(
          "Dataverse could not confirm a unique active user. No session was started.",
          "Dataverse не подтвердил, от чьего имени выполнен запрос. Режим не включён.",
        );
      case "UNCHANGED":
        return t(
          "Dataverse still returned your own account. Disable other impersonation sessions in this tab and retry.",
          "Dataverse вернул вашу учётную запись при обеих проверках. Отключите другие режимы имперсонализации в этой вкладке и повторите.",
        );
      case "WRONG_USER":
        return t(
          "Dataverse returned a different user. Check for another delegation session.",
          "Dataverse вернул другого пользователя. Проверьте, не включена ли имперсонализация в другом расширении.",
        );
      case "RULE":
        return t(
          "Chrome could not apply the tab rule. Reload the extension and check its site access.",
          "Chrome не смог применить правило для вкладки. Перезагрузите расширение и проверьте доступ к сайту.",
        );
      case "RULE_IDENTITY":
        return t(
          "Dataverse verified the user, but the tab returned a different identity. The rule was removed.",
          "Dataverse подтвердил пользователя, но вкладка вернула другую учётную запись. Правило снято. Проверьте другие расширения для Dynamics.",
        );
      case "ACTIVE":
        return t(
          "Verification after applying the tab rule failed. The rule was removed.",
          "После включения правила вкладка не прошла проверку WhoAmI. Правило снято.",
        );
      case "CLEANUP":
        return t(
          "Could not confirm removal of the rule. Close this Dynamics tab before continuing.",
          "Не удалось подтвердить снятие правила. Закройте эту вкладку Dynamics, прежде чем продолжать.",
        );
    }
    if (status === "401")
      return t(
        "Dataverse requires sign-in. Sign in again on this tab.",
        "Dataverse запросил авторизацию. Войдите в Dynamics заново.",
      );
    if (status === "403")
      return reason === "HTTP"
        ? t(
            "Dataverse denied delegation. Check your Act on Behalf of Another User privilege and the selected user’s access to this environment.",
            "Dataverse отклонил делегирование. Проверьте ваше право «Действовать от имени другого пользователя» и доступ выбранного пользователя к среде.",
          )
        : t(
            "Dataverse denied access to your current session. Reopen Dynamics.",
            "Dataverse отклонил запрос текущего пользователя. Откройте Dynamics заново.",
          );
    if (status === "429")
      return t(
        "Too many requests. Wait and retry.",
        "Слишком много запросов. Подождите и повторите.",
      );
    if (diagnostic)
      return t(
        "Dataverse rejected the WhoAmI check. Share the code below with your administrator.",
        "Dataverse отклонил проверку WhoAmI. Передайте код ниже администратору.",
      );
    return t(
      "Could not complete the session check. Refresh Dynamics and retry.",
      "Не удалось завершить проверку сеанса. Обновите вкладку Dynamics и повторите.",
    );
  };
  return { text: describe(), diagnostic };
}
