/**
 * jmeter_tree_templates_mixin.js
 * Mixin für JMeterTreeView (Element-Templates). Reines Code-Refactoring.
 */

export const jmeterTreeTemplatesMixin = {
  _getTemplateForElement(type) {
    switch (type) {
      case 'ThreadGroup':
        return {
          elementXml: `
            <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="Thread Gruppe (1 VU)" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </ThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'TransactionController':
        return {
          elementXml: `
            <TransactionController guiclass="TransactionControllerGui" testclass="TransactionController" testname="Transaktion - Neuer Schritt" enabled="true">
              <boolProp name="TransactionController.includeTimers">false</boolProp>
              <boolProp name="TransactionController.parent">true</boolProp>
            </TransactionController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'HTTPSamplerProxy':
        return {
          elementXml: `
            <HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="GET /api/example" enabled="true">
              <stringProp name="HTTPSampler.domain">example.com</stringProp>
              <stringProp name="HTTPSampler.port">443</stringProp>
              <stringProp name="HTTPSampler.protocol">https</stringProp>
              <stringProp name="HTTPSampler.path">/api/example</stringProp>
              <stringProp name="HTTPSampler.method">GET</stringProp>
              <boolProp name="HTTPSampler.follow_redirects">true</boolProp>
              <boolProp name="HTTPSampler.auto_redirects">false</boolProp>
              <boolProp name="HTTPSampler.use_keepalive">true</boolProp>
            </HTTPSamplerProxy>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ConstantTimer':
        return {
          elementXml: `
            <ConstantTimer guiclass="ConstantTimerGui" testclass="ConstantTimer" testname="Denkzeit (1000ms)" enabled="true">
              <stringProp name="ConstantTimer.delay">1000</stringProp>
            </ConstantTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ResponseAssertion':
        return {
          elementXml: `
            <ResponseAssertion guiclass="AssertionGui" testclass="ResponseAssertion" testname="Status 200 Prüfen" enabled="true">
              <stringProp name="Assertion.test_field">Assertion.response_code</stringProp>
              <intProp name="Assertion.test_type">8</intProp>
              <collectionProp name="Asserion.test_strings">
                <stringProp name="status_code">200</stringProp>
              </collectionProp>
            </ResponseAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'RegexExtractor':
        return {
          elementXml: `
            <RegexExtractor guiclass="RegexExtractorGui" testclass="RegexExtractor" testname="Token extrahieren" enabled="true">
              <stringProp name="RegexExtractor.useHeaders">false</stringProp>
              <stringProp name="RegexExtractor.refname">token</stringProp>
              <stringProp name="RegexExtractor.regex">"token":"([^"]+)"</stringProp>
              <stringProp name="RegexExtractor.template">$1$</stringProp>
              <stringProp name="RegexExtractor.default">NOT_FOUND</stringProp>
              <stringProp name="RegexExtractor.match_number">1</stringProp>
            </RegexExtractor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'HeaderManager':
        return {
          elementXml: `
            <HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="HTTP Header Manager" enabled="true">
              <collectionProp name="HeaderManager.headers">
                <elementProp name="" elementType="Header">
                  <stringProp name="Header.name">Content-Type</stringProp>
                  <stringProp name="Header.value">application/json</stringProp>
                </elementProp>
              </collectionProp>
            </HeaderManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CookieManager':
        return {
          elementXml: `
            <CookieManager guiclass="CookiePanel" testclass="CookieManager" testname="HTTP Cookie Manager" enabled="true">
              <collectionProp name="CookieManager.cookies"/>
              <boolProp name="CookieManager.clearEachIteration">true</boolProp>
              <boolProp name="CookieManager.controlledByThreadGroup">false</boolProp>
            </CookieManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'SetupThreadGroup':
        return {
          elementXml: `
            <SetupThreadGroup guiclass="SetupThreadGroupGui" testclass="SetupThreadGroup" testname="setUp Thread Gruppe" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </SetupThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'PostThreadGroup':
        return {
          elementXml: `
            <PostThreadGroup guiclass="PostThreadGroupGui" testclass="PostThreadGroup" testname="tearDown Thread Gruppe" enabled="true">
              <stringProp name="ThreadGroup.num_threads">1</stringProp>
              <stringProp name="ThreadGroup.ramp_time">1</stringProp>
              <boolProp name="ThreadGroup.same_user_on_next_iteration">true</boolProp>
              <stringProp name="ThreadGroup.on_sample_error">continue</stringProp>
              <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller" enabled="true">
                <boolProp name="LoopController.continue_forever">false</boolProp>
                <stringProp name="LoopController.loops">1</stringProp>
              </elementProp>
            </PostThreadGroup>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'TestAction':
        return {
          elementXml: `
            <TestAction guiclass="TestActionGui" testclass="TestAction" testname="Flow Control Action (Pause 1000ms)" enabled="true">
              <intProp name="ActionProcessor.action">1</intProp>
              <intProp name="ActionProcessor.target">0</intProp>
              <stringProp name="ActionProcessor.duration">1000</stringProp>
            </TestAction>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223Sampler':
        return {
          elementXml: `
            <JSR223Sampler guiclass="TestBeanGUI" testclass="JSR223Sampler" testname="JSR223 Sampler (Groovy)" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="parameters"></stringProp>
              <stringProp name="filename"></stringProp>
              <stringProp name="cacheKey">true</stringProp>
              <stringProp name="script">log.info("Ausführung JSR223 Sampler");
SampleResult.setResponseData("OK", "UTF-8");
</stringProp>
            </JSR223Sampler>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'DebugSampler':
        return {
          elementXml: `
            <DebugSampler guiclass="TestBeanGUI" testclass="DebugSampler" testname="Debug Sampler" enabled="true">
              <boolProp name="displayJMeterProperties">false</boolProp>
              <boolProp name="displayJMeterVariables">true</boolProp>
              <boolProp name="displaySystemProperties">false</boolProp>
            </DebugSampler>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'LoopController':
        return {
          elementXml: `
            <LoopController guiclass="LoopControlPanel" testclass="LoopController" testname="Loop Controller (10x)" enabled="true">
              <boolProp name="LoopController.continue_forever">false</boolProp>
              <stringProp name="LoopController.loops">10</stringProp>
            </LoopController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'IfController':
        return {
          elementXml: `
            <IfController guiclass="IfControllerPanel" testclass="IfController" testname="If Controller" enabled="true">
              <stringProp name="IfController.condition">\${__groovy(vars.get(&quot;status&quot;) == &quot;OK&quot;)}</stringProp>
              <boolProp name="IfController.evaluateAll">false</boolProp>
              <boolProp name="IfController.useExpression">true</boolProp>
            </IfController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'WhileController':
        return {
          elementXml: `
            <WhileController guiclass="WhileControllerGui" testclass="WhileController" testname="While Controller" enabled="true">
              <stringProp name="WhileController.condition">\${__groovy(vars.get(&quot;counter&quot;) != null &amp;&amp; vars.get(&quot;counter&quot;).toInteger() &lt; 5)}</stringProp>
            </WhileController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ForeachController':
        return {
          elementXml: `
            <ForeachController guiclass="ForeachControlPanel" testclass="ForeachController" testname="ForEach Controller" enabled="true">
              <stringProp name="ForeachController.inputVal">items</stringProp>
              <stringProp name="ForeachController.returnVal">item</stringProp>
              <boolProp name="ForeachController.useSeparator">true</boolProp>
            </ForeachController>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'OnceOnlyController':
        return {
          elementXml: `
            <OnceOnlyController guiclass="OnceOnlyControllerGui" testclass="OnceOnlyController" testname="Once Only Controller" enabled="true"/>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'GenericController':
        return {
          elementXml: `
            <GenericController guiclass="LogicControllerGui" testclass="GenericController" testname="Simple Controller" enabled="true"/>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSONPathAssertion':
        return {
          elementXml: `
            <JSONPathAssertion guiclass="JSONPathAssertionGui" testclass="JSONPathAssertion" testname="JSON Assertion ($.success)" enabled="true">
              <stringProp name="JSON_PATH">$.success</stringProp>
              <stringProp name="EXPECTED_VALUE">true</stringProp>
              <boolProp name="JSONVALIDATION">true</boolProp>
              <boolProp name="EXPECT_NULL">false</boolProp>
              <boolProp name="INVERT">false</boolProp>
              <boolProp name="ISREGEX">false</boolProp>
            </JSONPathAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'DurationAssertion':
        return {
          elementXml: `
            <DurationAssertion guiclass="DurationAssertionGui" testclass="DurationAssertion" testname="Duration Assertion (Max 2000ms)" enabled="true">
              <stringProp name="DurationAssertion.duration">2000</stringProp>
            </DurationAssertion>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'UniformRandomTimer':
        return {
          elementXml: `
            <UniformRandomTimer guiclass="UniformRandomTimerGui" testclass="UniformRandomTimer" testname="Uniform Random Timer" enabled="true">
              <stringProp name="ConstantTimer.delay">500</stringProp>
              <stringProp name="RandomTimer.range">1000.0</stringProp>
            </UniformRandomTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'GaussianRandomTimer':
        return {
          elementXml: `
            <GaussianRandomTimer guiclass="GaussianRandomTimerGui" testclass="GaussianRandomTimer" testname="Gaussian Random Timer" enabled="true">
              <stringProp name="ConstantTimer.delay">500</stringProp>
              <stringProp name="RandomTimer.range">300.0</stringProp>
            </GaussianRandomTimer>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'UserParameters':
        return {
          elementXml: `
            <UserParameters guiclass="UserParametersGui" testclass="UserParameters" testname="User Parameters" enabled="true">
              <collectionProp name="UserParameters.names">
                <stringProp name="userId">userId</stringProp>
              </collectionProp>
              <collectionProp name="UserParameters.thread_values">
                <collectionProp name="row_1">
                  <stringProp name="val">1001</stringProp>
                </collectionProp>
              </collectionProp>
              <boolProp name="UserParameters.per_iteration">false</boolProp>
            </UserParameters>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223PreProcessor':
        return {
          elementXml: `
            <JSR223PreProcessor guiclass="TestBeanGUI" testclass="JSR223PreProcessor" testname="JSR223 PreProcessor" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="script">vars.put("timestamp", String.valueOf(System.currentTimeMillis()));</stringProp>
              <stringProp name="cacheKey">true</stringProp>
            </JSR223PreProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSONPostProcessor':
        return {
          elementXml: `
            <JSONPostProcessor guiclass="JSONPostProcessorGui" testclass="JSONPostProcessor" testname="JSON Extractor ($.token)" enabled="true">
              <stringProp name="JSONPostProcessor.referenceNames">token</stringProp>
              <stringProp name="JSONPostProcessor.jsonPathExprs">$.token</stringProp>
              <stringProp name="JSONPostProcessor.match_numbers">1</stringProp>
              <stringProp name="JSONPostProcessor.defaultValues">NOT_FOUND</stringProp>
            </JSONPostProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'BoundaryExtractor':
        return {
          elementXml: `
            <BoundaryExtractor guiclass="BoundaryExtractorGui" testclass="BoundaryExtractor" testname="Boundary Extractor" enabled="true">
              <stringProp name="BoundaryExtractor.refname">extracted_token</stringProp>
              <stringProp name="BoundaryExtractor.lerror_value">NOT_FOUND</stringProp>
              <stringProp name="BoundaryExtractor.lboundary">&quot;token&quot;:&quot;</stringProp>
              <stringProp name="BoundaryExtractor.rboundary">&quot;</stringProp>
              <stringProp name="BoundaryExtractor.match_number">1</stringProp>
            </BoundaryExtractor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'JSR223PostProcessor':
        return {
          elementXml: `
            <JSR223PostProcessor guiclass="TestBeanGUI" testclass="JSR223PostProcessor" testname="JSR223 PostProcessor" enabled="true">
              <stringProp name="scriptLanguage">groovy</stringProp>
              <stringProp name="script">def response = prev.getResponseDataAsString();
log.info("Antwort (Preview): " + (response.length() > 80 ? response.take(80) + "..." : response));
</stringProp>
              <stringProp name="cacheKey">true</stringProp>
            </JSR223PostProcessor>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CacheManager':
        return {
          elementXml: `
            <CacheManager guiclass="CacheManagerGui" testclass="CacheManager" testname="HTTP Cache Manager" enabled="true">
              <boolProp name="clearEachIteration">true</boolProp>
              <boolProp name="useExpires">true</boolProp>
              <boolProp name="controlledByThread">false</boolProp>
            </CacheManager>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'CSVDataSet':
        return {
          elementXml: `
            <CSVDataSet guiclass="TestBeanGUI" testclass="CSVDataSet" testname="CSV Data Set Config" enabled="true">
              <stringProp name="filename">data.csv</stringProp>
              <stringProp name="fileEncoding">UTF-8</stringProp>
              <stringProp name="variableNames">username,password</stringProp>
              <boolProp name="ignoreFirstLine">false</boolProp>
              <stringProp name="delimiter">,</stringProp>
              <boolProp name="quotedData">false</boolProp>
              <boolProp name="recycle">true</boolProp>
              <boolProp name="stopThread">false</boolProp>
              <stringProp name="shareMode">shareMode.all</stringProp>
            </CSVDataSet>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'Arguments':
        return {
          elementXml: `
            <Arguments guiclass="ArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">
              <collectionProp name="Arguments.arguments">
                <elementProp name="BASE_URL" elementType="Argument">
                  <stringProp name="Argument.name">BASE_URL</stringProp>
                  <stringProp name="Argument.value">https://api.example.com</stringProp>
                  <stringProp name="Argument.metadata">=</stringProp>
                </elementProp>
              </collectionProp>
            </Arguments>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ConfigTestElement':
        return {
          elementXml: `
            <ConfigTestElement guiclass="HttpDefaultsGui" testclass="ConfigTestElement" testname="HTTP Request Defaults" enabled="true">
              <elementProp name="HTTPsampler.Arguments" elementType="Arguments" guiclass="HTTPArgumentsPanel" testclass="Arguments" testname="User Defined Variables" enabled="true">
                <collectionProp name="Arguments.arguments"/>
              </elementProp>
              <stringProp name="HTTPSampler.domain">api.example.com</stringProp>
              <stringProp name="HTTPSampler.port">443</stringProp>
              <stringProp name="HTTPSampler.protocol">https</stringProp>
            </ConfigTestElement>
          `,
          subTreeXml: `<hashTree/>`
        };

      case 'ResultCollector':
        return {
          elementXml: `
            <ResultCollector guiclass="ViewResultsFullVisualizer" testclass="ResultCollector" testname="View Results Tree" enabled="true">
              <boolProp name="ResultCollector.error_logging">false</boolProp>
              <objProp>
                <name>saveConfig</name>
                <value class="SampleSaveConfiguration">
                  <time>true</time>
                  <latency>true</latency>
                  <timestamp>true</timestamp>
                  <success>true</success>
                  <label>true</label>
                  <code>true</code>
                  <message>true</message>
                  <threadName>true</threadName>
                  <dataType>true</dataType>
                  <encoding>false</encoding>
                  <assertions>true</assertions>
                  <subresults>true</subresults>
                  <responseData>false</responseData>
                  <samplerData>false</samplerData>
                  <xml>false</xml>
                  <fieldNames>true</fieldNames>
                  <responseHeaders>false</responseHeaders>
                  <requestHeaders>false</requestHeaders>
                  <responseDataOnError>false</responseDataOnError>
                  <saveAssertionResultsFailureMessage>true</saveAssertionResultsFailureMessage>
                  <assertionsResultsToSave>0</assertionsResultsToSave>
                  <bytes>true</bytes>
                  <sentBytes>true</sentBytes>
                  <url>true</url>
                  <threadCounts>true</threadCounts>
                  <idleTime>true</idleTime>
                  <connectTime>true</connectTime>
                </value>
              </objProp>
              <stringProp name="filename"></stringProp>
            </ResultCollector>
          `,
          subTreeXml: `<hashTree/>`
        };

      default:
        return {
          elementXml: `<GenericElement testname="${type}" enabled="true"/>`,
          subTreeXml: `<hashTree/>`
        };
    }
  }
};
