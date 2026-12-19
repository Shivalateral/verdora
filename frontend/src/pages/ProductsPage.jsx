import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { ProductCard } from '@/components/ProductCard';

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'featured');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [page, setPage] = useState(1);
  const [searchHistory, setSearchHistory] = useState([]);

  useEffect(() => {
    setSearch(searchParams.get('search') || '');
    setCategory(searchParams.get('category') || '');
    setSort(searchParams.get('sort') || 'featured');
    setPage(1);
    try {
      setSearchHistory(JSON.parse(localStorage.getItem('verdora_search_history') || '[]'));
    } catch {
      setSearchHistory([]);
    }
  }, [searchParams]);

  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest('/categories'),
  });

  const queryString = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(category ? { category } : {}),
    ...(maxPrice ? { max_price: maxPrice } : {}),
    ...(inStockOnly ? { in_stock_only: 'true' } : {}),
    sort,
    page: String(page),
    page_size: '12',
  }).toString();

  const { data, isLoading } = useQuery({
    queryKey: ['products', queryString],
    queryFn: () => apiRequest(`/products?${queryString}`),
  });

  const updateFilter = (key, val) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set(key, val);
    else next.delete(key);
    setSearchParams(next);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-forest-700">Verdora Market</span>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-forest-950 mt-1">
            {category ? category.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'All Fresh Groceries'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-forest-600 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                updateFilter('search', e.target.value);
              }}
              placeholder="Filter by name or origin..."
              className="pl-9 pr-8 py-2 rounded-full bg-white border border-forest-900/15 text-sm focus:outline-none focus:ring-2 focus:ring-forest-600/30"
            />
            {search && (
              <button
                onClick={() => {
                  setSearch('');
                  updateFilter('search', '');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-charcoal-700"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              updateFilter('sort', e.target.value);
            }}
            className="px-4 py-2 rounded-full bg-white border border-forest-900/15 text-sm font-medium"
            aria-label="Sort products"
          >
            <option value="featured">Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name_asc">Name: A to Z</option>
            <option value="newest">Newest</option>
          </select>
        </div>
      </div>

      {searchHistory.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4 text-xs">
          <span className="text-charcoal-700 font-semibold">Recent searches:</span>
          {searchHistory.map((term) => (
            <button
              key={term}
              onClick={() => {
                setSearch(term);
                updateFilter('search', term);
              }}
              className="px-3 py-1 rounded-full bg-cream-200 hover:bg-forest-100 text-forest-900 font-medium"
            >
              {term}
            </button>
          ))}
        </div>
      )}

      {/* Category & Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-forest-900/10">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => updateFilter('category', '')}
            className={`relative px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
              !category ? 'text-cream-50' : 'bg-white border border-forest-900/15 text-charcoal-800 hover:bg-cream-100'
            }`}
          >
            {!category && (
              <motion.span
                layoutId="products-category-pill"
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                className="absolute inset-0 rounded-full bg-forest-900 -z-10"
              />
            )}
            All Aisles
          </button>
          {(catData?.items || []).map((c) => {
            const active = category === c.slug;
            return (
              <button
                key={c.id}
                onClick={() => updateFilter('category', c.slug)}
                className={`relative px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                  active ? 'text-cream-50' : 'bg-white border border-forest-900/15 text-charcoal-800 hover:bg-cream-100'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="products-category-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                    className="absolute inset-0 rounded-full bg-forest-900 -z-10"
                  />
                )}
                {c.name}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 text-xs font-medium">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="rounded text-forest-900"
            />
            In stock only
          </label>
          <div className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-forest-700" />
            <span>Max ₹</span>
            <input
              type="number"
              min="0"
              placeholder="Any"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-20 px-2.5 py-1 rounded-lg bg-white border border-forest-900/15 text-xs"
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="h-80 rounded-3xl bg-cream-200 animate-pulse" />
          ))}
        </div>
      ) : (data?.items || []).length === 0 ? (
        <div className="text-center py-20 bg-white rounded-3xl border border-forest-900/10">
          <p className="font-display text-2xl font-bold text-forest-950">No matching groceries found</p>
          <p className="text-sm text-charcoal-700 mt-2">Try clearing your filters or searching for spinach, milk, chicken, or rice.</p>
          <button
            onClick={() => {
              setMaxPrice('');
              setInStockOnly(false);
              setSearchParams({});
            }}
            className="mt-5 px-5 py-2.5 rounded-full bg-forest-900 text-cream-50 text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {(data?.items || []).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {data && data.pagination.total_pages > 1 && (
            <div className="flex justify-center gap-2 mt-10">
              {Array.from({ length: data.pagination.total_pages }, (_, idx) => idx + 1).map((pNum) => (
                <button
                  key={pNum}
                  onClick={() => setPage(pNum)}
                  className={`w-9 h-9 rounded-full text-xs font-bold ${
                    page === pNum ? 'bg-forest-900 text-cream-50' : 'bg-white border border-forest-900/15'
                  }`}
                >
                  {pNum}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
