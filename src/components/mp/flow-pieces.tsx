import { Check, Copy } from "@phosphor-icons/react";

export function CodeTiles({
  code,
  copied,
  onCopy,
}: {
  code: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      className={"mpc-code" + (copied ? " is-copied" : "")}
      onClick={onCopy}
      aria-label={`Copiar código ${code}`}
    >
      <span className="mpc-code-tiles">
        {code.split("").map((ch, i) => (
          <b key={i} style={{ ["--i" as string]: i }}>
            {ch}
          </b>
        ))}
      </span>
      <span className="mpc-code-copy">
        {copied ? <Check size={14} weight="bold" /> : <Copy size={14} weight="duotone" />}
        {copied ? "Copiado" : "Copiar código"}
      </span>
    </button>
  );
}

export function Dots() {
  return (
    <span className="mpc-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
