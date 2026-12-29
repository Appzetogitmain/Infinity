/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from '../../../../../web/router';
import { motion } from '../../../../../web/motion';
import { FiArrowLeft, FiSearch, FiHeart, FiUser, FiChevronRight } from '../../../../../web/icons';
import { publicCatalogService } from '../../../../services/catalogService';
import LogoLoader from '../../../../components/common/LogoLoader';
import BottomNav from '../../components/layout/BottomNav';
import { inr, toAssetUrl } from './shared';

// Master Product (e.g. "TV Wall") -> the Products inside it. Tapping a product opens its page,
// which lists the elements it is made of.
const MasterProductPage = () => {
  const navigate = useNavigate();
  const { slug } = useParams();
  const [loading, setLoading] = useState(true);
  const [master, setMaster] = useState(null);
  const [products, setProducts] = useState([]);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setNotFound(false);
    publicCatalogService.getInteriorMasterProduct(slug)
      .then((res) => {
        if (!alive) return;
        if (res?.success) {
          setMaster(res.data.master);
          setProducts(res.data.products || []);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => alive && setNotFound(true))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [slug]);

  if (loading) {
    return (
      <W.div className="min-h-screen bg-white flex items-center justify-center">
        <LogoLoader />
      </W.div>
    );
  }

  return (
    <W.div className="min-h-screen bg-white pb-28 font-sans antialiased select-none">
      <W.div className="sticky top-0 z-30 bg-white border-b border-gray-100 px-4 py-3 flex items-center justify-between">
        <W.div className="flex items-center gap-3">
          <W.button onClick={() => navigate(-1)} className="p-1 -ml-1 text-gray-800 hover:opacity-70 transition-opacity">
            <FiArrowLeft className="w-5 h-5" />
          </W.button>
          <W.img 
            src="/cleaning-expert-logo.png" 
            alt="Infinity" 
            onClick={() => navigate('/user/home')}
            className="w-8 h-8 rounded-xl object-cover shadow-xs cursor-pointer active:scale-95 transition-all" 
          />
        </W.div>
        <W.div className="flex items-center gap-3 text-gray-700">
          <W.button onClick={() => navigate('/user/home')} className="hover:opacity-70 transition-opacity"><FiSearch className="w-5 h-5" /></W.button>
          <W.button onClick={() => navigate('/user/cart')} className="hover:opacity-70 transition-opacity"><FiHeart className="w-5 h-5" /></W.button>
          <W.button onClick={() => navigate('/user/account')} className="hover:opacity-70 transition-opacity"><FiUser className="w-5 h-5" /></W.button>
        </W.div>
      </W.div>

      {notFound || !master ? (
        <W.p className="px-4 pt-10 text-center text-sm text-gray-500">This collection is not available right now.</W.p>
      ) : (
        <>
          <W.div className="px-4 pt-5 pb-4">
            <W.h1 className="text-2xl font-extrabold font-serif text-[#0F766E] tracking-tight leading-tight">{master.title}</W.h1>
            {master.description && <W.p className="text-[11px] text-gray-500 mt-1 font-normal">{master.description}</W.p>}
          </W.div>

          {products.length === 0 ? (
            <W.p className="px-4 pt-6 text-center text-sm text-gray-500">No designs available yet.</W.p>
          ) : (
            <W.div className="px-2.5 sm:px-4 grid grid-cols-2 gap-2 sm:gap-3">
              {products.map((p) => {
                const img = toAssetUrl(p.image);
                return (
                  <motion.div
                    key={p.id}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => navigate(`/user/interior/product/${p.id}`)}
                    className="group bg-white rounded-xl sm:rounded-2xl overflow-hidden border border-gray-100 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col"
                  >
                    <W.div className="aspect-[4/3] w-full overflow-hidden bg-gray-100 flex items-center justify-center">
                      {img ? (
                        <W.img src={img} alt={p.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                      ) : (
                        <W.span className="text-xl sm:text-2xl font-black text-gray-300">{String(p.title || '?').charAt(0).toUpperCase()}</W.span>
                      )}
                    </W.div>
                    <W.div className="p-1.5 sm:p-2.5 flex items-center justify-between gap-1 bg-white flex-1 min-w-0">
                      <W.div className="min-w-0 flex-1">
                        <W.h3 className="font-bold text-[#0F766E] text-[9.5px] sm:text-xs md:text-sm leading-tight line-clamp-2">{p.title}</W.h3>
                        {p.startsAt > 0 && (
                          <W.p className="text-[8px] sm:text-[10px] md:text-[11px] text-gray-500 mt-0.5 leading-tight truncate">Starts at {inr(p.startsAt)}</W.p>
                        )}
                      </W.div>
                      <W.div className="hidden sm:flex w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#F0F4F8] items-center justify-center shrink-0 ml-1 text-[#0F766E]">
                        <FiChevronRight className="w-3 h-3" />
                      </W.div>
                    </W.div>
                  </motion.div>
                );
              })}
            </W.div>
          )}
        </>
      )}

      <BottomNav />
    </W.div>
  );
};

export default MasterProductPage;
