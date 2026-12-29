import { call, fmtBase, fmtMoney, getEvent, getMoney, getStore } from '../api/operate.js';
import { Icon, useStoreRevision } from './ui.jsx';

function DealField({ label, id, value = '', placeholder, type = 'text', inputMode, children }: Record<string, any>) {
  return (
    <div className="field">
      {label ? <label htmlFor={id}>{label}</label> : null}
      {children || (
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          className="input"
          defaultValue={value ?? ''}
          placeholder={placeholder}
        />
      )}
    </div>
  );
}

function DealSeg({ id, values, selected }: Record<string, any>) {
  return (
    <div className="seg" id={id}>
      {values.map((v: any) => {
        const [val, lbl = val] = Array.isArray(v) ? v : [v, v];
        return (
          <button
            type="button"
            key={val}
            data-v={val}
            className={selected === val ? 'on' : ''}
            onClick={(e: any) => call('segPick', e.currentTarget)}
          >
            {lbl}
          </button>
        );
      })}
    </div>
  );
}

export function ShowDealForm({ eid, inline }: { eid: string; inline?: boolean }) {
  const storeRev = useStoreRevision();
  const e = getEvent(eid);
  const f = e?.finance || {};
  const s = getStore()?.settings || {};
  const currencies = Object.keys(s.fx || {});
  void storeRev;

  const saveOpts = inline ? { keepOpen: true } : undefined;

  return (
    <div className={inline ? 'show-deal-form' : undefined}>
      <div className="row-2">
        <DealField label="Fee" id="fi-fee" type="number" inputMode="decimal" value={f.fee} placeholder="8000" />
        <DealField label="Currency">
          <select id="fi-cur" className="input" defaultValue={f.currency || s.baseCurrency}>
            {currencies.map((c: string) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </DealField>
      </div>
      <DealField label="Deal type">
        <DealSeg
          id="fi-deal"
          values={['Guarantee', 'Guarantee + Bonus', 'Door split', 'Fee + Travel']}
          selected={f.dealType || 'Guarantee'}
        />
      </DealField>
      <div className="row-2">
        <DealField label="Agent commission %" id="fi-comm" type="number" inputMode="decimal" value={f.commission} placeholder="10" />
        <DealField label="Per diem" id="fi-pd" type="number" inputMode="decimal" value={f.perDiem} placeholder="150" />
      </div>
      <DealField label="Payment status">
        <DealSeg id="fi-paid" values={[['0', 'Unpaid'], ['1', 'Paid']]} selected={f.paid ? '1' : '0'} />
      </DealField>
      <DealField label="Fee visibility">
        <DealSeg id="fi-nd" values={[['0', 'Show fee'], ['1', 'Not disclosed']]} selected={f.notDisclosed ? '1' : '0'} />
      </DealField>
      <button type="button" className="btn" id="fi-save" onClick={() => call('saveFinance', eid, saveOpts)}>
        Save deal
      </button>
      <p className="hint" style={{ textAlign: 'left', paddingTop: 10 }}>
        Foreign fees auto-convert to {s.baseCurrency || 'your base currency'}.
      </p>
    </div>
  );
}

function DealSummary({ show }: { show: any }) {
  const fin = show.finance || {};
  if (fin.notDisclosed) {
    return (
      <p className="hint" style={{ textAlign: 'left', padding: '12px 2px 0' }}>
        Fee is hidden on the overview — team still sees “not disclosed”.
      </p>
    );
  }
  const money = getMoney();
  const c = money && money.eventCalc ? money.eventCalc(show) : null;
  if (!c || (!c.gross && !c.expenses && !c.perDiem)) return null;
  const store = getStore();
  const base = store?.settings?.baseCurrency;
  const showBase = c.cur && base && c.cur !== base;

  return (
    <div className="show-deal-summary">
      <div className="deal-head" style={{ marginTop: 14 }}>
        <div>
          <div className="deal-k">
            {(fin.dealType || 'Fee')}
            {fin.estimated ? ' · est.' : ''}
          </div>
          {c.gross ? <div className="deal-amount">{fmtMoney ? fmtMoney(c.gross, c.cur) : c.gross}</div> : null}
          {showBase && c.gross ? <div className="deal-meta">≈ {fmtBase(c.grossBase)}</div> : null}
        </div>
      </div>
      <div className="divi" style={{ margin: '13px 0' }} />
      <div className="deal-rows">
        {c.gross ? (
          <div className="deal-row">
            <span className="deal-row-k">Fee</span>
            <span className="deal-row-v">{fmtMoney ? fmtMoney(c.gross, c.cur) : c.gross}</span>
          </div>
        ) : null}
        {c.commissionAmt ? (
          <div className="deal-row">
            <span className="deal-row-k">Agent commission ({fin.commission}%)</span>
            <span className="deal-row-v neg">− {fmtMoney ? fmtMoney(c.commissionAmt, c.cur) : c.commissionAmt}</span>
          </div>
        ) : null}
        {c.expenses ? (
          <div className="deal-row">
            <span className="deal-row-k">Expenses</span>
            <span className="deal-row-v neg">− {fmtMoney ? fmtMoney(c.expenses, c.cur) : c.expenses}</span>
          </div>
        ) : null}
        {c.perDiem ? (
          <div className="deal-row">
            <span className="deal-row-k">Per diem</span>
            <span className="deal-row-v pos">+ {fmtMoney ? fmtMoney(c.perDiem, c.cur) : c.perDiem}</span>
          </div>
        ) : null}
        <div className="divi" style={{ margin: '4px 0' }} />
        <div className="deal-row deal-row-total">
          <span className="deal-row-k">Net take-home</span>
          <span className="deal-row-v">{fmtMoney ? fmtMoney(c.net, c.cur) : c.net}</span>
        </div>
        {showBase && fmtBase ? (
          <div className="deal-row">
            <span className="deal-row-k" />
            <span className="deal-meta">≈ {fmtBase(c.netBase)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ShowDealInline({ show }: { show: any }) {
  const storeRev = useStoreRevision();
  const fin = show.finance || { expenses: [] };
  const formKey = `${show.id}-${storeRev}-${(fin.expenses || []).length}-${fin.fee}-${fin.paid}`;
  const money = getMoney();
  const c = money && money.eventCalc ? money.eventCalc(show) : { cur: fin.currency || 'EUR' };
  const expenseOpts = { keepOpen: true };

  return (
    <div className="show-deal-inline">
      <ShowDealForm key={formKey} eid={show.id} inline />
      <DealSummary show={show} />
      <small className="show-deal-expenses-head">Expenses</small>
      {(fin.expenses || []).length ? (
        <div className="deal-expenses" style={{ marginTop: 6 }}>
          {fin.expenses.map((x: any) => (
            <div className="deal-row" key={x.id}>
              <span className="deal-row-k">{x.label || 'Expense'}</span>
              <span className="deal-row-v">
                {fmtMoney ? fmtMoney(x.amount, c.cur) : x.amount}{' '}
                <button
                  type="button"
                  className="del"
                  style={{ opacity: 0.6, padding: '0 4px' }}
                  onClick={() => call('delExpense', show.id, x.id)}
                >
                  <Icon name="x" size={13} />
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="hint" style={{ textAlign: 'left', padding: '4px 2px 8px' }}>No expenses added yet.</p>
      )}
      <div className="row-2" style={{ marginTop: 4 }}>
        <DealField id="ex-label" placeholder="Flights, accommodation…" />
        <DealField id="ex-amt" type="number" inputMode="decimal" placeholder="Amount" />
      </div>
      <button
        type="button"
        className="btn secondary"
        style={{ marginTop: 8 }}
        onClick={() => call('saveExpense', show.id, expenseOpts)}
      >
        <Icon name="plus" size={15} /> Add expense
      </button>
      <button
        type="button"
        className="btn secondary"
        style={{ marginTop: 10, width: '100%' }}
        onClick={() => call('createInvoiceFromEvent', show.id)}
      >
        <Icon name="receipt" size={15} /> Create invoice
      </button>
    </div>
  );
}
