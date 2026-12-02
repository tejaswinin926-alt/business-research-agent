import { Card } from "@/components/ui/Card";
import { ReportItemsList } from "@/components/report/ReportItemsList";
import type { BusinessResearchReport } from "@/types/report";
import type { SourceReference } from "@/types/research";

interface ProductsServicesProps {
  productsAndServices: BusinessResearchReport["productsAndServices"];
  sourceLookup: Record<string, SourceReference>;
}

export function ProductsServices({
  productsAndServices,
  sourceLookup,
}: ProductsServicesProps) {
  return (
    <Card id="products" title="B. Products and Services">
      <p className="mb-3 text-sm leading-relaxed text-stone-700">
        {productsAndServices.summary}
      </p>
      <ReportItemsList
        items={productsAndServices.offerings}
        sourceLookup={sourceLookup}
      />
    </Card>
  );
}
