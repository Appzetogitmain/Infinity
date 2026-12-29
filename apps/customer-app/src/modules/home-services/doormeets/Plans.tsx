/* eslint-disable */
// @ts-nocheck -- written with the elements of the Doormeets pages, which have no types
import React, { useCallback, useEffect, useState } from 'react';
import { W } from './web/elements';
import { window } from './web/dom';
import { useNavigate } from './web/router';
import { toast } from './web/toast';
import { FiArrowLeft, FiCheck, FiStar } from './web/icons';
import api from './web-app/services/api';
import LogoLoader from './web-app/components/common/LogoLoader';

const outfit = { fontFamily: "'Outfit', sans-serif", color: 'var(--text-primary)' };
const card = { backgroundColor: 'var(--card-bg)', borderColor: 'var(--border)' };
const Point = ({ children }) => (
  <W.div className="flex items-center gap-2">
    <FiCheck className="w-4 h-4 text-emerald-600" />
    <W.span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{children}</W.span>
  </W.div>
);

/** The plans of the admin. Bought from the Infinity balance; the free services come off the bill by themselves. */
const Plans = () => {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [buying, setBuying] = useState(false);
  const load = useCallback(() => api.get('/public/plans').then((res) => setData(res.data.data)).catch(() => toast.error('Could not load the plans')), []);
  useEffect(() => { load(); }, [load]);

  const buy = async (plan) => {
    if (data.balance < plan.price) {
      toast.error(`You have ₹${data.balance}. Add money to your Infinity wallet first.`);
      return;
    }
    if (!(await window.confirm(`Buy ${plan.name} for ₹${plan.price} from your wallet?`))) return;
    setBuying(true);
    try {
      await api.post(`/users/plans/${plan.id}/buy`);
      toast.success('Your plan has started');
      await load();
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Could not buy the plan');
    } finally {
      setBuying(false);
    }
  };

  if (!data) return <LogoLoader />;
  return (
    <W.div className="min-h-screen pb-20" style={{ backgroundColor: 'var(--background)' }}>
      <W.header className="sticky top-0 z-40 border-b" style={{ backgroundColor: 'var(--background)', borderColor: 'var(--border)' }}>
        <W.div className="px-4 py-4 flex items-center gap-3">
          <W.button onClick={() => navigate(-1)} className="w-9 h-9 rounded-md flex items-center justify-center shadow-sm border" style={{ ...card, color: 'var(--text-primary)' }}>
            <FiArrowLeft className="w-5 h-5" />
          </W.button>
          <W.h1 className="text-lg font-bold" style={outfit}>Plans</W.h1>
        </W.div>
      </W.header>
      <W.main className="px-4 py-4 space-y-4">
        {data.mine && (
          <W.div className="rounded-xl p-4 border" style={{ backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}>
            <W.p className="text-xs font-bold uppercase text-emerald-700">Your plan</W.p>
            <W.h2 className="text-xl font-bold mt-1" style={outfit}>{data.mine.name}</W.h2>
            <W.p className="text-xs mt-1 mb-3" style={{ color: 'var(--text-secondary)' }}>Runs until {data.mine.endsAt}</W.p>
            <W.div className="space-y-2">
              {data.mine.services.map((s) => <Point key={s.id}>{`${s.name}: ${s.left} left`}</Point>)}
              {data.mine.freeVisits && <Point>No visit fee</Point>}
            </W.div>
          </W.div>
        )}
        {data.plans.map((plan) => (
          <W.div key={plan.id} className="rounded-xl p-4 border shadow-sm" style={card}>
            <W.div className="flex items-start justify-between">
              <W.div className="flex-1 pr-3">
                <W.h2 className="text-lg font-bold" style={outfit}>{plan.name}</W.h2>
                {plan.tagline ? <W.p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{plan.tagline}</W.p> : null}
              </W.div>
              <W.div className="items-end">
                <W.p className="text-xl font-bold text-[#0F766E]">₹{plan.price}</W.p>
                <W.p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{plan.days} days</W.p>
              </W.div>
            </W.div>
            {plan.description ? <W.p className="text-sm mt-3" style={{ color: 'var(--text-secondary)' }}>{plan.description}</W.p> : null}
            <W.div className="space-y-2 mt-3">
              {plan.services.map((name) => <Point key={name}>{`${name}: ${plan.usesEach} ${plan.usesEach === 1 ? 'time' : 'times'} free`}</Point>)}
              {plan.freeVisits && <Point>No visit fee</Point>}
            </W.div>
            {!data.mine && (
              <W.button onClick={() => buy(plan)} disabled={buying} className="w-full mt-4 h-11 rounded-lg text-white font-bold text-sm flex items-center justify-center" style={{ backgroundColor: '#0F766E' }}>
                {buying ? 'Please wait...' : 'Buy this plan'}
              </W.button>
            )}
          </W.div>
        ))}
        {!data.plans.length && !data.mine && (
          <W.div className="py-16 flex flex-col items-center">
            <FiStar className="w-10 h-10 text-gray-300" />
            <W.p className="text-sm mt-3" style={{ color: 'var(--text-secondary)' }}>There are no plans yet.</W.p>
          </W.div>
        )}
      </W.main>
    </W.div>
  );
};
export default Plans;
