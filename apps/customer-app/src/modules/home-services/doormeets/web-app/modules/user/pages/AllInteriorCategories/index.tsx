/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import { localStorage, env } from '../../../../../web/dom';
import React, { useState, useEffect } from "react";
import { useNavigate } from '../../../../../web/router';
import { motion } from '../../../../../web/motion';
import { FiArrowLeft, FiSearch, FiHeart, FiUser, FiChevronRight } from '../../../../../web/icons';
import { publicCatalogService } from "../../../../services/catalogService";
import LogoLoader from "../../../../components/common/LogoLoader";
import BottomNav from "../../components/layout/BottomNav";

const toAssetUrl = (url) => {
  if (!url) return "";
  const clean = String(url).replace("/api/upload", "/upload");
  if (clean.startsWith("http")) return clean;
  const base = (env.VITE_API_BASE_URL || "http://localhost:5000").replace(/\/api$/, "");
  return `${base}${clean.startsWith("/") ? "" : "/"}${clean}`;
};

const fallbackCategories = [
  { id: "tv-wall", title: "TV Wall", slug: "tv-wall", description: "Make a statement in your living space.", image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&auto=format&fit=crop&q=80" },
  { id: "bed-back-wall", title: "Bed Back Wall", slug: "bed-back-wall", description: "Create a calming & luxurious bedroom.", image: "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?w=800&auto=format&fit=crop&q=80" },
  { id: "living-room", title: "Living Room", slug: "living-room", description: "Stylish walls for modern homes.", image: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=800&auto=format&fit=crop&q=80" },
  { id: "entrance", title: "Entrance", slug: "entrance", description: "Give a lasting first impression.", image: "https://images.unsplash.com/photo-1513694203232-719a280e022f?w=800&auto=format&fit=crop&q=80" },
  { id: "study", title: "Study", slug: "study", description: "A focused space, designed beautifully.", image: "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=800&auto=format&fit=crop&q=80" },
  { id: "mandir", title: "Mandir", slug: "mandir", description: "Serene walls for your sacred space.", image: "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=800&auto=format&fit=crop&q=80" },
];

const AllInteriorCategories = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setLoading(true);
        const zoneId = localStorage.getItem("user_zone_id");
        // Master Products first; the old image-based categories only until some exist.
        const masters = await publicCatalogService.getInteriorMasterProducts().catch(() => null);
        if (masters?.success && masters.data?.length > 0) {
          setCategories(masters.data.map((m) => ({ ...m, isMaster: true })));
          return;
        }
        const res = await publicCatalogService.getInteriorStorefront(zoneId);
        if (res?.success && res.data?.categories?.length > 0) {
          setCategories(res.data.categories);
        } else {
          setCategories(fallbackCategories);
        }
      } catch (err) {
        setCategories(fallbackCategories);
      } finally {
        setLoading(false);
      }
    };
    fetchCategories();
  }, []);

  const handleCategoryClick = (category) => {
    if (category.isMaster) {
      navigate(`/user/interior/master/${category.slug}`);
      return;
    }
    navigate(`/user/interior/${category.slug || category.id}`, {
      state: { category, isImageConsultant: true },
    });
  };

  if (loading) {
    return (
      <W.div className="min-h-screen bg-white flex items-center justify-center">
        <LogoLoader />
      </W.div>
    );
  }

  return (
    <W.div className="min-h-screen bg-white pb-28 font-sans antialiased select-none">

      {/* HEADER */}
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
          <W.button onClick={() => navigate("/user/home")} className="hover:opacity-70 transition-opacity">
            <FiSearch className="w-5 h-5" />
          </W.button>
          <W.button onClick={() => navigate("/user/cart")} className="hover:opacity-70 transition-opacity">
            <FiHeart className="w-5 h-5" />
          </W.button>
          <W.button onClick={() => navigate("/user/account")} className="hover:opacity-70 transition-opacity">
            <FiUser className="w-5 h-5" />
          </W.button>
        </W.div>
      </W.div>

      {/* PAGE TITLE */}
      <W.div className="px-4 pt-5 pb-4">
        <W.h1 className="text-2xl font-extrabold font-serif text-[#0F766E] tracking-tight leading-tight">
          Service Categories
        </W.h1>
        <W.p className="text-[11px] text-gray-500 mt-1 font-normal">
          Explore wall solutions for every space in your home.
        </W.p>
      </W.div>

      {/* CATEGORIES 2-COLUMN GRID */}
      <W.div className="px-3 sm:px-4 grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {categories.map((category, idx) => {
          const img =
            toAssetUrl(category.image || category.homeIconUrl || category.bannerImage) ||
            fallbackCategories[idx % fallbackCategories.length]?.image;

          return (
            <motion.div
              key={category.id || category._id || idx}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => handleCategoryClick(category)}
              className="group bg-white rounded-2xl overflow-hidden border border-gray-100 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col"
            >
              {/* Image */}
              <W.div className="aspect-[4/3] w-full overflow-hidden bg-gray-100 relative">
                <W.img
                  src={img}
                  alt={category.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  onError={(e) => { e.target.src = fallbackCategories[0].image; }}
                />
              </W.div>

              {/* Card Details */}
              <W.div className="p-2.5 sm:p-3 flex items-center justify-between gap-1.5 bg-white flex-1">
                <W.div className="min-w-0 flex-1">
                  <W.h3 className="font-bold text-[#0F766E] text-[11px] sm:text-xs md:text-sm leading-tight truncate sm:whitespace-normal">
                    {category.title}
                  </W.h3>
                  {category.description && (
                    <W.p className="text-[9.5px] sm:text-[10.5px] text-gray-500 mt-0.5 line-clamp-2 leading-tight">
                      {category.description}
                    </W.p>
                  )}
                </W.div>
                <W.div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#F0F4F8] flex items-center justify-center shrink-0 ml-1 text-[#0F766E]">
                  <FiChevronRight className="w-3.5 h-3.5" />
                </W.div>
              </W.div>
            </motion.div>
          );
        })}
      </W.div>

      <BottomNav />
    </W.div>
  );
};

export default AllInteriorCategories;
