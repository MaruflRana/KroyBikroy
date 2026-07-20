"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import type {
  ConversationDetailDto,
  ConversationMessageDto,
  ConversationMessagePageDto,
  ConversationPageDto,
  ConversationSummaryDto,
  Locale,
  NotificationInboxItemDto,
  NotificationPageDto,
} from "@kroybikroy/contracts";

import { idempotencyKey, privateApi, PrivateApiError } from "../lib/private-api";
import { signInHref } from "../lib/return-to";

const copy = {
  en: {
    demo: "Demonstration data",
    messages: "Messages",
    empty: "No conversations yet. A thread appears after you send a listing request.",
    loading: "Loading…",
    unread: "unread",
    readOnly: "This request is closed. The thread remains available as read-only history.",
    send: "Send message",
    placeholder: "Write a plain-text message",
    older: "Load older messages",
    notifications: "Notifications",
    notificationEmpty: "No in-app notifications yet.",
    markAll: "Mark all read",
    markRead: "Mark read",
    retry: "Try again",
  },
  bn: {
    demo: "ডেমোনস্ট্রেশন তথ্য",
    messages: "বার্তা",
    empty: "এখনো কোনো কথোপকথন নেই। তালিকায় অনুরোধ পাঠালে থ্রেড তৈরি হবে।",
    loading: "লোড হচ্ছে…",
    unread: "অপঠিত",
    readOnly: "অনুরোধটি বন্ধ। ইতিহাসটি পড়া যাবে, নতুন বার্তা পাঠানো যাবে না।",
    send: "বার্তা পাঠান",
    placeholder: "সাধারণ টেক্সট বার্তা লিখুন",
    older: "পুরোনো বার্তা লোড করুন",
    notifications: "নোটিফিকেশন",
    notificationEmpty: "এখনো কোনো ইন-অ্যাপ নোটিফিকেশন নেই।",
    markAll: "সব পড়া হয়েছে চিহ্নিত করুন",
    markRead: "পড়া হয়েছে",
    retry: "আবার চেষ্টা করুন",
  },
} as const;

function redirectOnUnauthorized(
  error: unknown,
  locale: Locale,
  returnTo: string,
  router: ReturnType<typeof useRouter>,
) {
  if (error instanceof PrivateApiError && error.status === 401) {
    router.replace(signInHref(locale, returnTo));
    return true;
  }
  return false;
}

function ConversationRow({ item, locale }: { item: ConversationSummaryDto; locale: Locale }) {
  const t = copy[locale];
  return (
    <Link className="conversation-row" href={`/account/messages/${item.id}?lang=${locale}`}>
      <img src={item.listing.imagePath} alt="" width="96" height="72" />
      <div>
        <div className="conversation-row-meta">
          <strong>{item.counterpartLabel}</strong>
          <time>
            {new Date(item.lastActivityAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
          </time>
        </div>
        <h2>{item.listing[locale === "bn" ? "titleBn" : "titleEn"]}</h2>
        <p>{item.readOnly ? t.readOnly : item.requestType}</p>
      </div>
      {item.unreadCount > 0 ? (
        <span className="unread-badge">
          {item.unreadCount} {t.unread}
        </span>
      ) : null}
    </Link>
  );
}

export function ConversationsClient({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [page, setPage] = useState<ConversationPageDto | null>(null);
  const [error, setError] = useState("");

  async function load(cursor?: string) {
    setError("");
    try {
      const response = await privateApi<ConversationPageDto>(
        `/conversations${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      setPage((current) =>
        cursor && current
          ? { ...response, items: [...current.items, ...response.items] }
          : response,
      );
    } catch (caught) {
      if (!redirectOnUnauthorized(caught, locale, `/account/messages?lang=${locale}`, router)) {
        setError(
          locale === "bn" ? "কথোপকথন লোড করা যায়নি।" : "Conversations could not be loaded.",
        );
      }
    }
  }

  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <div className="section-heading-row">
        <h1>{t.messages}</h1>
        {page?.unreadCount ? (
          <span className="unread-badge">
            {page.unreadCount} {t.unread}
          </span>
        ) : null}
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {page === null ? (
        <p>{t.loading}</p>
      ) : page.items.length === 0 ? (
        <p>{t.empty}</p>
      ) : (
        <div className="conversation-list">
          {page.items.map((item) => (
            <ConversationRow item={item} locale={locale} key={item.id} />
          ))}
        </div>
      )}
      {page?.nextCursor ? (
        <button
          className="secondary-action"
          onClick={() => void load(page.nextCursor ?? undefined)}
          type="button"
        >
          {locale === "bn" ? "আরও দেখুন" : "Load more"}
        </button>
      ) : null}
    </section>
  );
}

export function ConversationDetailClient({
  locale,
  conversationId,
}: {
  locale: Locale;
  conversationId: string;
}) {
  const t = copy[locale];
  const router = useRouter();
  const endRef = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<ConversationDetailDto | null>(null);
  const [messages, setMessages] = useState<ConversationMessageDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(initial = false) {
    try {
      const [nextDetail, page] = await Promise.all([
        privateApi<ConversationDetailDto>(`/conversations/${encodeURIComponent(conversationId)}`),
        privateApi<ConversationMessagePageDto>(
          `/conversations/${encodeURIComponent(conversationId)}/messages`,
        ),
      ]);
      setDetail(nextDetail);
      setMessages(page.items);
      setCursor(page.nextCursor);
      await privateApi(`/conversations/${encodeURIComponent(conversationId)}/read`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (initial) setTimeout(() => endRef.current?.scrollIntoView({ block: "end" }), 0);
    } catch (caught) {
      if (
        !redirectOnUnauthorized(
          caught,
          locale,
          `/account/messages/${conversationId}?lang=${locale}`,
          router,
        )
      ) {
        setError(
          locale === "bn" ? "কথোপকথনটি পাওয়া যায়নি।" : "This conversation is unavailable.",
        );
      }
    }
  }

  useEffect(() => {
    void load(true);
  }, [conversationId]);

  async function older() {
    if (!cursor) return;
    const page = await privateApi<ConversationMessagePageDto>(
      `/conversations/${encodeURIComponent(conversationId)}/messages?cursor=${encodeURIComponent(cursor)}`,
    );
    setMessages((current) => [...page.items, ...current]);
    setCursor(page.nextCursor);
  }

  async function send(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await privateApi(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ body }),
      });
      setBody("");
      await load(true);
    } catch {
      setError(locale === "bn" ? "বার্তা পাঠানো যায়নি।" : "The message could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  if (!detail)
    return (
      <section className="private-card">
        <p>{error || t.loading}</p>
      </section>
    );
  return (
    <section className="private-card wide-card conversation-detail" data-conversation-ready="true">
      <span className="demo-label">{t.demo}</span>
      <div className="conversation-heading">
        <div>
          <p className="eyebrow">{detail.counterpartLabel}</p>
          <h1>{detail.listing[locale === "bn" ? "titleBn" : "titleEn"]}</h1>
        </div>
        <Link
          className="secondary-action"
          href={`/account/requests/${detail.requestId}?lang=${locale}`}
        >
          {locale === "bn" ? "অনুরোধ দেখুন" : "View request"}
        </Link>
      </div>
      {cursor ? (
        <button className="text-action" onClick={() => void older()} type="button">
          {t.older}
        </button>
      ) : null}
      <div className="message-thread" aria-live="polite">
        {messages.map((message) => (
          <article
            className={`message-bubble ${message.senderSide === "REQUESTER" ? "requester-message" : "seller-message"}`}
            key={message.id}
          >
            <p>{message.body}</p>
            <time>
              {new Date(message.sentAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}
            </time>
          </article>
        ))}
        <div ref={endRef} />
      </div>
      {detail.readOnly ? (
        <p className="slice-notice">{t.readOnly}</p>
      ) : (
        <form className="message-composer" onSubmit={(event) => void send(event)}>
          <label className="sr-only" htmlFor="message-body">
            {t.placeholder}
          </label>
          <textarea
            id="message-body"
            maxLength={2000}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t.placeholder}
            required
            rows={3}
            value={body}
          />
          <button className="primary-action" disabled={busy || !body.trim()} type="submit">
            {t.send}
          </button>
        </form>
      )}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function NotificationRow({
  item,
  locale,
  onRead,
}: {
  item: NotificationInboxItemDto;
  locale: Locale;
  onRead: (id: string) => void;
}) {
  const t = copy[locale];
  const href = item.metadata.conversationId
    ? `/account/messages/${item.metadata.conversationId}?lang=${locale}`
    : item.metadata.requestId
      ? `/account/requests/${item.metadata.requestId}?lang=${locale}`
      : item.metadata.requirementId
        ? `/account/requirements/${item.metadata.requirementId}?lang=${locale}`
        : null;
  return (
    <article className={item.readAt ? "notification-row" : "notification-row unread-notification"}>
      <div>
        <h2>{locale === "bn" ? item.titleBn : item.titleEn}</h2>
        <p>{locale === "bn" ? item.bodyBn : item.bodyEn}</p>
        <time>{new Date(item.createdAt).toLocaleString(locale === "bn" ? "bn-BD" : "en-BD")}</time>
      </div>
      <div className="row-actions">
        {href ? (
          <Link className="secondary-action" href={href}>
            {locale === "bn" ? "খুলুন" : "Open"}
          </Link>
        ) : null}
        {!item.readAt ? (
          <button className="text-action" onClick={() => onRead(item.id)} type="button">
            {t.markRead}
          </button>
        ) : null}
      </div>
    </article>
  );
}

export function NotificationsClient({ locale }: { locale: Locale }) {
  const t = copy[locale];
  const router = useRouter();
  const [page, setPage] = useState<NotificationPageDto | null>(null);
  async function load() {
    try {
      setPage(await privateApi<NotificationPageDto>("/notifications"));
    } catch (error) {
      redirectOnUnauthorized(error, locale, `/account/notifications?lang=${locale}`, router);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function read(id: string) {
    await privateApi(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
    await load();
  }
  async function readAll() {
    await privateApi("/notifications/read-all", { method: "POST" });
    await load();
  }
  return (
    <section className="private-card wide-card interaction-page">
      <span className="demo-label">{t.demo}</span>
      <div className="section-heading-row">
        <h1>{t.notifications}</h1>
        {page?.unreadCount ? (
          <button className="secondary-action" onClick={() => void readAll()} type="button">
            {t.markAll} ({page.unreadCount})
          </button>
        ) : null}
      </div>
      {page === null ? (
        <p>{t.loading}</p>
      ) : page.items.length === 0 ? (
        <p>{t.notificationEmpty}</p>
      ) : (
        <div className="notification-list">
          {page.items.map((item) => (
            <NotificationRow
              item={item}
              locale={locale}
              onRead={(id) => void read(id)}
              key={item.id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
