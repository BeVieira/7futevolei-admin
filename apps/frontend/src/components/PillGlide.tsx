import { KeyboardEvent, useRef } from "react";

// `shortLabel`: texto no lugar do `label` em tela estreita (celular).
type Option = { key: string; label: string; shortLabel?: string };

type Props = {
  options: Option[];
  value: string;
  onChange: (key: string) => void;
  // Nome do grupo pra leitor de tela.
  label: string;
  disabled?: boolean;
};

// Seletor de uma opção entre poucas, com a "pílula" que desliza até a opção
// tocada (tap pill glide). Segmentos de mesma largura: a pílula é uma só e
// anda por `translateX`, então a animação não depende do texto.
export function PillGlide({
  options,
  value,
  onChange,
  label,
  disabled = false,
}: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex(option => option.key === value),
  );

  function handleKeyDown(e: KeyboardEvent, index: number) {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].key);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative grid rounded-full border border-line bg-raised p-1"
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-1 rounded-full bg-accent shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />
      {options.map((option, index) => {
        const selected = index === activeIndex;
        return (
          <button
            key={option.key}
            ref={element => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.key)}
            onKeyDown={e => handleKeyDown(e, index)}
            className={`relative z-10 min-h-[40px] truncate rounded-full px-2 text-sm font-medium transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed ${
              selected ? "text-white" : "text-muted hover:text-ink"
            }`}
          >
            {option.shortLabel ? (
              <>
                <span className="sm:hidden" aria-hidden>
                  {option.shortLabel}
                </span>
                <span className="hidden sm:inline" aria-hidden>
                  {option.label}
                </span>
                <span className="sr-only">{option.label}</span>
              </>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}
