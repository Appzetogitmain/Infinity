/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from '../../../../../web/router';
import { publicCatalogService } from '../../../../services/catalogService';
import { useCart } from '../../../../context/CartContext';
import LogoLoader from '../../../../components/common/LogoLoader';
import InteriorProductView from '../../../../components/interior/InteriorProductView';
import { toAssetUrl, share, bookConsultation } from './shared';

// Product page: hero images, the price details (one row per element line - their sum is the
// product's price) and the grid of elements. Tapping an element opens that element's own page.
const ProductPage = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { addToCart } = useCart();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    publicCatalogService.getInteriorProduct(id)
      .then((res) => { if (alive) setData(res?.success ? res.data : null); })
      .catch(() => alive && setData(null))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [id]);

  if (loading) {
    return (
      <W.div className="min-h-screen bg-white flex items-center justify-center">
        <LogoLoader />
      </W.div>
    );
  }

  if (!data) {
    return (
      <W.div className="min-h-screen bg-white flex flex-col items-center justify-center gap-3 px-6 text-center">
        <W.p className="text-sm text-gray-500">This design is not available right now.</W.p>
        <W.button onClick={() => navigate(-1)} className="text-xs font-bold text-[#0F766E] underline">Go back</W.button>
      </W.div>
    );
  }

  const { product, priceDetails, elements, recommendedProducts = [], consultation, design } = data;
  const cover = toAssetUrl(product.images?.[0] || elements.find((e) => e.images?.[0]?.url)?.images[0].url);

  return (
    <W.div className="w-full flex justify-center bg-gray-50 min-h-screen">
      <W.div className="w-full max-w-md bg-white min-h-screen relative">
        <InteriorProductView
          product={product}
          priceDetails={priceDetails}
          elements={elements}
          recommendedProducts={recommendedProducts}
          consultation={consultation}
          design={design}
          resolveImage={toAssetUrl}
          onBack={() => navigate(-1)}
          onShare={() => share(product.title)}
          liked={liked}
          onToggleLike={() => setLiked((v) => !v)}
          onElementClick={(elementId) => navigate(`/user/interior/element/${elementId}?product=${product.id}`)}
          onProductClick={(recommended) => navigate(`/user/interior/product/${recommended.id}`)}
          onBook={() => bookConsultation({ addToCart, navigate, consultation, title: product.title, image: cover, elements })}
        />
      </W.div>
    </W.div>
  );
};

export default ProductPage;
