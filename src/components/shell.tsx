import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  AudioLines,
  AudioWaveform,
  Disc3,
  Flame,
  Gamepad2,
  Gauge,
  Heart,
  History,
  Home,
  Library,
  ListMusic,
  Menu,
  Orbit,
  PlayCircle,
  Scissors,
  Search,
  Settings,
  SlidersVertical,
  Sparkles,
  Speaker,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { MiniPlayer, PlayerBar } from "@/components/player-ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { settingsStore } from "@/music/library";
import { playerStore, restorePlayer } from "@/player/player";

interface NavItem {
  to:
    | "/"
    | "/buscar"
    | "/biblioteca"
    | "/favoritos"
    | "/playlists"
    | "/historial"
    | "/reproductor"
    | "/dj"
    | "/bass"
    | "/rebajado"
    | "/ecualizador"
    | "/audio-8d"
    | "/efectos"
    | "/remix"
    | "/visualizador"
    | "/fun"
    | "/ajustes";
  label: string;
  icon: LucideIcon;
}

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Música",
    items: [
      { to: "/", label: "Inicio", icon: Home },
      { to: "/buscar", label: "Buscar", icon: Search },
      { to: "/biblioteca", label: "Biblioteca", icon: Library },
      { to: "/favoritos", label: "Favoritos", icon: Heart },
      { to: "/playlists", label: "Playlists", icon: ListMusic },
      { to: "/historial", label: "Historial", icon: History },
      { to: "/reproductor", label: "Reproductor", icon: PlayCircle },
    ],
  },
  {
    group: "Estudio",
    items: [
      { to: "/dj", label: "DJ Mixer", icon: Disc3 },
      { to: "/bass", label: "Bass Engine", icon: Speaker },
      { to: "/rebajado", label: "Rebajado Studio", icon: Gauge },
      { to: "/ecualizador", label: "Equalizer Studio", icon: SlidersVertical },
      { to: "/audio-8d", label: "8D Audio", icon: Orbit },
      { to: "/efectos", label: "Effects Lab", icon: Sparkles },
      { to: "/remix", label: "Remix Studio", icon: Scissors },
      { to: "/visualizador", label: "Visualizer", icon: AudioWaveform },
    ],
  },
  {
    group: "Más",
    items: [
      { to: "/fun", label: "Fun Mode", icon: Gamepad2 },
      { to: "/ajustes", label: "Configuración", icon: Settings },
    ],
  },
];

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2 px-2 py-1" aria-label="SHIT MUSIC, inicio">
      <span className="metal grid h-9 w-9 place-items-center rounded-xl">
        <Flame className="h-5 w-5" />
      </span>
      <span className="font-display text-lg font-extrabold tracking-tight">
        SHIT <span className="metal-text">MUSIC</span>
      </span>
    </Link>
  );
}

function NavList({ onPick }: { onPick?: () => void }) {
  return (
    <nav aria-label="Secciones" className="space-y-5">
      {NAV.map((g) => (
        <div key={g.group}>
          <p className="px-3 pb-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground/70">
            {g.group}
          </p>
          <ul className="space-y-0.5">
            {g.items.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  {...(onPick ? { onClick: onPick } : {})}
                  activeOptions={{ exact: true }}
                  className="group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                  activeProps={{ className: "bg-card text-foreground [&_svg]:text-primary-glow" }}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function HeaderSearch() {
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const onSearch = location.pathname === "/buscar";
  const urlQ = onSearch ? String((location.search as Record<string, unknown>)["q"] ?? "") : "";
  const [text, setText] = useState(urlQ);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current) setText(urlQ);
    typed.current = false;
  }, [urlQ, onSearch]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const go = (q: string, replace: boolean) =>
    void navigate({ to: "/buscar", search: q.trim() ? { q: q.trim() } : {}, replace });

  return (
    <form
      role="search"
      className="min-w-0 flex-1 sm:max-w-lg"
      onSubmit={(e) => {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        go(text, onSearch);
      }}
    >
      <label className="flex h-11 items-center gap-2 rounded-full border border-transparent bg-card px-4 transition-colors focus-within:border-primary">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (!onSearch) return;
            typed.current = true;
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => go(v, true), 380);
          }}
          aria-label="Buscar canciones o artistas"
          placeholder="¿Qué quieres escuchar?"
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground/70 [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground"
            onClick={() => {
              setText("");
              if (onSearch) go("", true);
            }}
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </label>
    </form>
  );
}

const BOTTOM: NavItem[] = [
  { to: "/", label: "Inicio", icon: Home },
  { to: "/buscar", label: "Buscar", icon: Search },
  { to: "/biblioteca", label: "Biblioteca", icon: Library },
  { to: "/dj", label: "DJ", icon: Disc3 },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const { theme } = useStore(settingsStore);
  const { error } = useStore(playerStore);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => restorePlayer(), []);
  useEffect(() => {
    document.documentElement.classList.toggle("theme-graphite", theme === "graphite");
  }, [theme]);
  useEffect(() => {
    if (error) toast(error);
  }, [error]);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);
  useEffect(() => {
    const off = () => toast("Sin conexión. La música se reanudará cuando vuelva internet.");
    const on = () => toast("Conexión recuperada.");
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-background p-3 lg:flex">
          <Brand />
          <NavList />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background px-3 sm:px-5">
            <button
              type="button"
              aria-label="Abrir menú"
              onClick={() => setMenu(true)}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-foreground lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <HeaderSearch />
            <Link
              to="/visualizador"
              aria-label="Visualizer"
              className="ml-auto hidden h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-muted-foreground hover:text-foreground sm:grid"
            >
              <AudioLines className="h-5 w-5" />
            </Link>
            <Link
              to="/ajustes"
              aria-label="Configuración"
              className="hidden h-11 w-11 shrink-0 place-items-center rounded-full bg-card text-muted-foreground hover:text-foreground sm:grid"
            >
              <Settings className="h-5 w-5" />
            </Link>
          </header>
          <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-surface">
            <div key={pathname} className="page-in mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-7">
              {children}
            </div>
          </main>
        </div>
      </div>

      <PlayerBar />
      <MiniPlayer />
      <nav
        aria-label="Navegación principal"
        className="grid shrink-0 grid-cols-5 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {BOTTOM.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: true }}
            className="flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground"
            activeProps={{ className: "text-foreground [&_svg]:text-primary-glow" }}
          >
            <item.icon className="h-5 w-5" />
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMenu(true)}
          className="flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground"
        >
          <Menu className="h-5 w-5" />
          Más
        </button>
      </nav>

      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="w-72 overflow-y-auto border-border bg-background p-3">
          <SheetHeader className="p-0 text-left">
            <SheetTitle asChild>
              <div>
                <Brand />
              </div>
            </SheetTitle>
            <SheetDescription className="sr-only">Menú de secciones</SheetDescription>
          </SheetHeader>
          <div className="mt-4">
            <NavList onPick={() => setMenu(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
