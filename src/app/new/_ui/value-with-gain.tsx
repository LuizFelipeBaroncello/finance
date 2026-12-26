import type { Position } from "../_lib/investments";
import { percent } from "../_lib/money";
import { Money } from "./kit";

/** Valor de hoje e, embaixo, quanto ganhou ou perdeu. */
export function ValueWithGain({ position }: { position: Position }) {
  const { gain, invested, value } = position;
  return (
    <>
      <Money value={value} />
      {gain !== null && Math.abs(gain) >= 0.01 && (
        <span className={`block text-[13px] font-normal ${gain > 0 ? "text-n-good" : "text-n-warn"}`}>
          {gain > 0 ? "+" : "−"}
          <Money value={Math.abs(gain)} />
          {!!invested && ` (${percent(Math.abs(gain) / invested)})`}
        </span>
      )}
    </>
  );
}
