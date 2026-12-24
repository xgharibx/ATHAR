/** What the calculator worked out, as a small table: zakat, shares of an estate, a sum, a date. */
import { rowsOf, type Sum } from "./read";

export function SumTable({ sum }: { sum: Sum }) {
  return (
    <>
      <table className="a2-sum"><tbody>{rowsOf(sum).map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody></table>
      {sum.price_note ? <a className="a2-note inline-flex min-h-11 items-center underline underline-offset-4" href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a> : null}
    </>
  );
}
