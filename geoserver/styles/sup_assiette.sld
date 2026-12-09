<?xml version="1.0" encoding="UTF-8"?>
<StyledLayerDescriptor version="1.0.0"
    xmlns="http://www.opengis.net/sld" xmlns:ogc="http://www.opengis.net/ogc"
    xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xsi:schemaLocation="http://www.opengis.net/sld http://schemas.opengis.net/sld/1.0.0/StyledLayerDescriptor.xsd">
  <NamedLayer>
    <Name>sup_assiette</Name>
    <UserStyle>
      <Title>Servitudes d'utilité publique</Title>
      <FeatureTypeStyle>
        <Rule>
          <Name>patrimoine</Name><Title>Patrimoine (AC1, AC2, AC4)</Title>
          <ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>groupe</ogc:PropertyName><ogc:Literal>patrimoine</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>
          <PolygonSymbolizer>
            <Fill>
              <GraphicFill>
                <Graphic>
                  <Mark><WellKnownName>shape://slash</WellKnownName><Stroke><CssParameter name="stroke">#7B3294</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></Mark>
                  <Size>10</Size>
                </Graphic>
              </GraphicFill>
            </Fill>
            <Stroke><CssParameter name="stroke">#7B3294</CssParameter><CssParameter name="stroke-width">1.2</CssParameter><CssParameter name="stroke-dasharray">6 3</CssParameter></Stroke>
          </PolygonSymbolizer>
        </Rule>
        <Rule>
          <Name>risques</Name><Title>Risques (PM1, PM2)</Title>
          <ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>groupe</ogc:PropertyName><ogc:Literal>risques</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>
          <PolygonSymbolizer>
            <Fill>
              <GraphicFill>
                <Graphic>
                  <Mark><WellKnownName>shape://backslash</WellKnownName><Stroke><CssParameter name="stroke">#08519C</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></Mark>
                  <Size>10</Size>
                </Graphic>
              </GraphicFill>
            </Fill>
            <Stroke><CssParameter name="stroke">#08519C</CssParameter><CssParameter name="stroke-width">1.2</CssParameter><CssParameter name="stroke-dasharray">6 3</CssParameter></Stroke>
          </PolygonSymbolizer>
        </Rule>
        <Rule>
          <Name>reseaux</Name><Title>Réseaux (I4, PT)</Title>
          <ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>groupe</ogc:PropertyName><ogc:Literal>reseaux</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>
          <PolygonSymbolizer>
            <Fill>
              <GraphicFill>
                <Graphic>
                  <Mark><WellKnownName>shape://times</WellKnownName><Stroke><CssParameter name="stroke">#E6550D</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></Mark>
                  <Size>10</Size>
                </Graphic>
              </GraphicFill>
            </Fill>
            <Stroke><CssParameter name="stroke">#E6550D</CssParameter><CssParameter name="stroke-width">1.2</CssParameter><CssParameter name="stroke-dasharray">6 3</CssParameter></Stroke>
          </PolygonSymbolizer>
        </Rule>
        <Rule>
          <Name>transports</Name><Title>Transports (T1...)</Title>
          <ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>groupe</ogc:PropertyName><ogc:Literal>transports</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>
          <PolygonSymbolizer>
            <Fill>
              <GraphicFill>
                <Graphic>
                  <Mark><WellKnownName>shape://horline</WellKnownName><Stroke><CssParameter name="stroke">#525252</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></Mark>
                  <Size>10</Size>
                </Graphic>
              </GraphicFill>
            </Fill>
            <Stroke><CssParameter name="stroke">#525252</CssParameter><CssParameter name="stroke-width">1.2</CssParameter><CssParameter name="stroke-dasharray">6 3</CssParameter></Stroke>
          </PolygonSymbolizer>
        </Rule>
        <Rule>
          <Name>autre</Name><Title>Autres servitudes</Title>
          <ogc:Filter><ogc:PropertyIsEqualTo><ogc:PropertyName>groupe</ogc:PropertyName><ogc:Literal>autre</ogc:Literal></ogc:PropertyIsEqualTo></ogc:Filter>
          <PolygonSymbolizer>
            <Fill>
              <GraphicFill>
                <Graphic>
                  <Mark><WellKnownName>shape://vertline</WellKnownName><Stroke><CssParameter name="stroke">#31A354</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></Mark>
                  <Size>10</Size>
                </Graphic>
              </GraphicFill>
            </Fill>
            <Stroke><CssParameter name="stroke">#31A354</CssParameter><CssParameter name="stroke-width">1.2</CssParameter><CssParameter name="stroke-dasharray">6 3</CssParameter></Stroke>
          </PolygonSymbolizer>
        </Rule>
      </FeatureTypeStyle>
    </UserStyle>
  </NamedLayer>
</StyledLayerDescriptor>
