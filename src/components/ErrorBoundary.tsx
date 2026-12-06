import { Component, type ReactNode } from "react";

// Last line of defence: if rendering throws (e.g. a saved table or share
// link with data this version can't handle), show a way out instead of a
// blank page.
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-bold">Något gick fel</h1>
        <p className="text-sm text-muted-foreground">
          Tabellen kunde inte visas. Om du öppnade en delad länk kan den vara
          trasig eller skapad i en annan version.
        </p>
        <button
          type="button"
          className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted"
          onClick={() => {
            window.location.hash = "";
            window.location.reload();
          }}
        >
          Ladda om utan länk
        </button>
      </div>
    );
  }
}
