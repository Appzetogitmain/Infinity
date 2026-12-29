/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../web/elements';
import React, { useEffect, useState } from 'react';
import { Link } from '../../../web/router';
import { FiMail, FiPhone, FiMessageCircle, FiArrowLeft } from '../../../web/icons';
import { configService } from '../../services/configService';

// Public support page (no login needed) for the user and vendor apps. Shows the support contacts the admin
// sets in Settings -> System & Support.
const digits = (s) => String(s || '').replace(/\D/g, '');
const whatsappLink = (s) => {
  const d = digits(s);
  return d ? `https://wa.me/${d.length === 10 ? `91${d}` : d}` : '';
};

const PublicSupport = ({ app = 'user' }) => {
  const [info, setInfo] = useState(null);
  const loginPath = app === 'vendor' ? '/vendor/login' : '/user/login';

  useEffect(() => {
    let cancelled = false;
    configService.getSettings()
      .then((res) => { if (!cancelled) setInfo(res?.settings || {}); })
      .catch(() => { if (!cancelled) setInfo({}); });
    return () => { cancelled = true; };
  }, []);

  const email = info?.supportEmail || '';
  const phones = String(info?.supportPhone || '').split(',').map((p) => p.trim()).filter(Boolean);
  const whatsapp = info?.supportWhatsapp || '';

  const rows = [
    { key: 'email', icon: FiMail, label: 'Email', items: [{ text: email, href: `mailto:${email}` }] },
    { key: 'phone', icon: FiPhone, label: 'Call us', items: phones.map((p) => ({ text: p, href: `tel:${digits(p)}` })) },
    { key: 'wa', icon: FiMessageCircle, label: 'WhatsApp', items: whatsapp ? [{ text: whatsapp, href: whatsappLink(whatsapp), external: true }] : [] }
  ].filter((r) => r.items.length > 0);

  return (
    <W.div className="min-h-screen bg-white dark:bg-zinc-950 text-gray-900 dark:text-zinc-100 font-sans">
      <W.div className="max-w-md mx-auto px-5 py-8">
        <Link to={loginPath} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-zinc-400 hover:text-gray-800 dark:hover:text-zinc-200">
          <FiArrowLeft className="w-4 h-4" /> Back to login
        </Link>

        <W.h1 className="mt-6 text-2xl font-bold">Contact Support</W.h1>
        <W.p className="mt-1.5 text-sm text-gray-500 dark:text-zinc-400">
          Having trouble signing in or need help with your account? Reach out and our team will get back to you.
        </W.p>

        <W.div className="mt-6 space-y-3">
          {info === null && <W.p className="text-sm text-gray-400">Loading…</W.p>}
          {rows.map((row) => (
            <W.div key={row.key} className="flex items-start gap-3 p-4 rounded-xl border border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-900">
              <W.span className="w-9 h-9 shrink-0 rounded-full bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center">
                <row.icon className="w-4 h-4" />
              </W.span>
              <W.div className="min-w-0">
                <W.p className="text-xs font-medium text-gray-500 dark:text-zinc-400">{row.label}</W.p>
                {row.items.map((it) => (
                  <W.a
                    key={it.href}
                    href={it.href}
                    {...(it.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                    className="block text-sm font-semibold text-gray-900 dark:text-zinc-100 hover:text-[#0F766E] break-all"
                  >
                    {it.text}
                  </W.a>
                ))}
              </W.div>
            </W.div>
          ))}
        </W.div>

        <W.p className="mt-8 text-center text-xs text-gray-400 dark:text-zinc-500">&copy; {new Date().getFullYear()} Infinity. All rights reserved.</W.p>
      </W.div>
    </W.div>
  );
};

export default PublicSupport;
