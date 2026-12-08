"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { useApp } from "./AppContext";
import {
  IconCalendar,
  IconCheck,
  IconHistory,
  IconHome,
  IconImage,
  IconList,
  IconLogout,
  IconPlus,
  IconSettings,
  IconTerminal,
  IconText,
} from "./icons";

const NAV = [
  { href: "/", label: "Dashboard", Icon: IconHome },
  { href: "/calendar", label: "Calendário", Icon: IconCalendar },
  { href: "/posts", label: "Agendamentos", Icon: IconList },
  { href: "/approvals", label: "Aprovações", Icon: IconCheck },
  { href: "/media", label: "Biblioteca de mídias", Icon: IconImage },
  { href: "/captions", label: "Legendas", Icon: IconText },
  { href: "/history", label: "Histórico", Icon: IconHistory },
  { href: "/logs", label: "Logs e tentativas", Icon: IconTerminal },
  { href: "/settings", label: "Configurações", Icon: IconSettings },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useApp();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-60 md:border-b-0 md:border-r">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 text-white">
          <IconSendMini />
        </div>
        <div>
          <p className="text-sm font-semibold leading-tight">Insta Scheduler</p>
          <p className="text-[11px] text-slate-500">Automação de publicações</p>
        </div>
      </div>
      <div className="px-3">
        <Link href="/posts/new" className="btn-primary w-full">
          <IconPlus width={16} height={16} /> Nova publicação
        </Link>
      </div>
      <nav className="mt-4 flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible">
        {NAV.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
              isActive(href) ? "bg-slate-100 font-medium text-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Icon width={17} height={17} className={isActive(href) ? "text-accent" : ""} />
            {label}
          </Link>
        ))}
      </nav>
      <div className="hidden border-t border-slate-200 p-3 md:block">
        <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <button onClick={logout} className="btn-ghost btn-sm" title="Sair" aria-label="Sair">
            <IconLogout width={16} height={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}

function IconSendMini() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
  );
}
