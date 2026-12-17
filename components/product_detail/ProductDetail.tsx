'use client';

import React, { Suspense, useEffect, useRef } from 'react';
import MobileBuyBar from './MobileBuyBar';
import { useGetProductsQuery } from '@/redux/features/products/productApiSlice';
import { notFound } from 'next/navigation';
import ProductInfo from '@/components/product_detail/ProductInfo';
import ImageGallery from '@/components/product_detail/ImageGallery';
import ProductBreadcrumb from '@/components/product_detail/ProductBreadcrumb';
import ProductAccordion from './ProductAccordion';
import ProductFormBoxes from './ProductFormBoxes';
import QuickBoxBuilder from './QuickBoxBuilder';
import ProductFormGeneral from './ProductFormGeneral';
import ChristmasDeliveryCountdown from '@/components/common/ChristmasDeliveryCountdown';
import FlavourGrid from '../flavours/FlavourCarousel';
import Reviews from '../common/Reviews';
import ProductCard from '../store/ProductCard';
import { Product } from '@/types/products';
import { useExperiment } from '@/hooks/useExperiment';
import { BOX_BUILDER_EXPERIMENT, BUILDER_ADD_TO_CART } from '@/types/experiments';
import { track as trackEvent, toAmount, CURRENCY } from '@/utils/analytics';
import { useHydrated } from '@/hooks/useHydrated';
import { useGetCartQuery } from '@/redux/features/carts/cartApiSlice';
import { getDiscountedPrice } from '@/utils/useProductDiscountedPrice';

const ProductTemplate: React.FC<{ slug: string; initialProducts?: Product[] }> = ({ slug, initialProducts }) => {
	// Explicitly provide the type for the query result
	const { data, isLoading, error } = useGetProductsQuery();
	// The split point for the box-builder A/B test. Asked for on every product
	// page so the assignment resolves alongside the product query rather than
	// after it — a builder that appears and is then swapped is both a bad
	// experience and a dirty impression.
	const { variant, isLoading: variantLoading, track } = useExperiment(BOX_BUILDER_EXPERIMENT);
	// The form column, watched by the mobile buy bar.
	const formRef = useRef<HTMLDivElement>(null);
	const { data: cart } = useGetCartQuery();
	// Prefer the SSR-provided products for the first render (SEO / no spinner),
	// then let the client query keep them current.
	// Live data only after hydration, so the first render matches the HTML.
	const hydrated = useHydrated();
	const products: Product[] = (hydrated ? data : undefined) ?? initialProducts ?? [];

	const viewed = products.find((p) => p.slug === slug);
	useEffect(() => {
		if (!viewed) return;
		const price = toAmount(viewed.current_price ?? viewed.base_price);
		trackEvent('view_item', {
			currency: CURRENCY,
			value: price,
			items: [{ item_id: String(viewed.id), item_name: viewed.name, item_category: viewed.category?.name, price }],
		});
		// Once per product page, not on every products refetch.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [viewed?.id]);

	// Only block the whole page while we genuinely have nothing to show. The A/B
	// variant only affects the builder, so it waits inside that section instead
	// of holding back the whole (server-rendered) product page.
	if (!products.length && isLoading) {
		return <div className="text-primary-text dark:text-primary-text-light">Loading products...</div>;
	}

	if (!products.length && error) {
		return <div className="text-primary-text dark:text-primary-text-light">Error loading products.</div>;
	}

	const product = products.find((p) => p.slug === slug);

	if (!product) {
		notFound();
	}

	// Categories whose products are customisable "boxes" (multi-step form with
	// allergen/flavour selection). Summer Break clearance boxes behave like
	// Signature Boxes, just Surprise-Me only.
	const BOX_CATEGORY_SLUGS = ['signature-boxes', 'summer-break-boxes'];
	const isSignatureBox =
		product.category?.id === 1 ||
		(product.category?.slug ? BOX_CATEGORY_SLUGS.includes(product.category.slug) : false);

	const galleryImagesUrls = product.gallery_images?.map((image) => image.image);
	const images = [product.image, ...(galleryImagesUrls || [])].filter(
		(image): image is string => !!image
	);

	const SLUG_SIGNATURE_BOXES = 'signature-boxes';
	const SLUG_CHOCOLATE_BARKS = 'chocolate-barks';
	const SLUG_HOT_CHOCOLATE = 'hot-chocolate';

	// const otherBoxes = products.filter((p) => 
	// 	p.category?.slug === SLUG_SIGNATURE_BOXES ||
	// 	p.category?.slug === SLUG_CHOCOLATE_BARKS
	// );

	const boxes = products.filter((p) =>
		p.category?.slug === SLUG_SIGNATURE_BOXES
	);

	const otherBoxes = boxes.filter((p) => p.id !== product.id);

	const hotChocolate = products.filter((p) =>
		p.category?.slug === SLUG_HOT_CHOCOLATE
	);

	const chocolateBarks = products.filter((p) =>
		p.category?.slug === SLUG_CHOCOLATE_BARKS
	);

	return (
		<div className="max-w-[95vw] mx-auto">
			<ProductBreadcrumb product={product} />
			<div className="grid grid-cols-1 md:grid-cols-[30%,1fr,30%] gap-2 md:gap-4 py-2 relative">
				<div className="">
					<ProductInfo product={product} />

					<div className="hidden md:block">
						<ProductAccordion isSignatureBox={isSignatureBox} product={product} />
					</div>
				</div>

				<div className="block w-full relative">
					<ImageGallery images={images} />
				</div>

				<div ref={formRef} id="product-form" className="flex flex-col top-48 py-0 w-full gap-y-12 scroll-mt-24">
					<div>
					<Suspense fallback="Loading...">
						{isSignatureBox ? (
							variantLoading ? (
								<div className="text-primary-text dark:text-primary-text-light">Loading...</div>
							) : variant === 'quick' ? (
								<QuickBoxBuilder
									product={product}
									onAddedToCart={() => track(BUILDER_ADD_TO_CART)}
								/>
							) : (
								<ProductFormBoxes
									product={product}
									onAddedToCart={() => track(BUILDER_ADD_TO_CART)}
								/>
							)
						) : (
							<ProductFormGeneral product={product} />
						)}
					</Suspense>
					{/* Under the form, so under its Add to Cart whichever form
					    this product uses. Not on a sold-out product. */}
					{!product.sold_out && (
						<ChristmasDeliveryCountdown variant="inline" className="mt-4" />
					)}
					</div>
				</div>

				<div className="block md:hidden mt-10">
					<ProductAccordion isSignatureBox={isSignatureBox} product={product} />
				</div>
			</div>

			<MobileBuyBar
				targetRef={formRef}
				productId={product.id}
				name={product.name}
				price={product.current_price ?? product.base_price}
				discountedPrice={getDiscountedPrice(cart?.discount, product.id, product.current_price ?? product.base_price)}
				isBox={isSignatureBox}
				soldOut={!!product.sold_out}
			/>

			<div className="my-16">
				<h2 className="text-center text-xl my-5 font-bold text-primary-text dark:text-primary-text-light">Our Flavours</h2>
				<FlavourGrid />
			</div>

			<div className="mt-10">
				<h2 className="text-center text-xl my-5 font-bold text-primary-text dark:text-primary-text-light">Reviews</h2>
				<Reviews />
			</div>

			{/* Other Boxes */}
			<div className="mt-5">
				<h2 className="text-center text-xl my-5 font-bold text-primary-text dark:text-primary-text-light">Need More Boxes?</h2>
				<div className="flex justify-center">
					<div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
						{otherBoxes.map((prod: Product) => (
							<ProductCard key={prod.name} product={prod} />
						))}
					</div>
				</div>
			</div>

			{/* Chocolate Barks */}
			<div className="mt-5">
				<h2 className="text-center text-xl my-5 font-bold text-primary-text dark:text-primary-text-light">Introducing our Chocolate Barks</h2>
				<div className="flex justify-center">
					<div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
						{chocolateBarks.map((prod: Product) => (
							<ProductCard key={prod.name} product={prod} />
						))}
					</div>
				</div>
			</div>

			{/* Hot Chocolate */}
			<div className="mt-5">
				<h2 className="text-center text-xl my-5 font-bold text-primary-text dark:text-primary-text-light">Try Our Hot Chocolate</h2>
				<div className="flex justify-center">
					<div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
						{hotChocolate.map((prod: Product) => (
							<ProductCard key={prod.name} product={prod} />
						))}
					</div>
				</div>
			</div>
		</div>
	);
};

export default ProductTemplate;
