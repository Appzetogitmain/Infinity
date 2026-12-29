/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
import { W } from '../../../../../web/elements';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from '../../../../../web/router';
import { publicCatalogService } from '../../../../services/catalogService';
import { useCart } from '../../../../context/CartContext';
import LogoLoader from '../../../../components/common/LogoLoader';
import ConsultantElementDetailRenderer from '../../../../components/consultant/ConsultantElementDetailRenderer';
import { toAssetUrl, share, bookConsultation } from './shared';

// Element page: the full details of one element (images, price per unit, specifications, what is
// included, care/installation notes). "Back to Full Design" returns to its product.
const ElementPage = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const fromProduct = searchParams.get('product');
  const { addToCart } = useCart();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    publicCatalogService.getInteriorElement(id, fromProduct)
      .then((res) => { if (alive) setData(res?.success ? res.data : null); })
      .catch(() => alive && setData(null))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [id, fromProduct]);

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
        <W.p className="text-sm text-gray-500">This element is not available right now.</W.p>
        <W.button onClick={() => navigate(-1)} className="text-xs font-bold text-[#0F766E] underline">Go back</W.button>
      </W.div>
    );
  }

  const { element, product, consultation, design } = data;
  const backToProduct = () => navigate(`/user/interior/product/${product.id}`);
  const shownElement = {
    ...element,
    images: (element.images || []).map((img) => ({ ...img, url: toAssetUrl(img.url) }))
  };

  return (
    <W.div className="w-full flex justify-center bg-gray-50 min-h-screen">
      <W.div className="w-full max-w-md bg-white min-h-screen relative">
        <ConsultantElementDetailRenderer
          product={shownElement}
          categoryName={product.title}
          design={design}
          consultationFee={Number(consultation?.fee) || 0}
          consultationNote={consultation?.note || ''}
          resolveImage={toAssetUrl}
          onBack={backToProduct}
          onShare={() => share(element.name)}
          onToggleLike={() => setLiked((v) => !v)}
          isLiked={liked}
          onBookConsultation={() => bookConsultation({
            addToCart,
            navigate,
            consultation,
            title: product.title,
            image: shownElement.images[0]?.url,
            elements: [element]
          })}
        />
      </W.div>
    </W.div>
  );
};

export default ElementPage;
