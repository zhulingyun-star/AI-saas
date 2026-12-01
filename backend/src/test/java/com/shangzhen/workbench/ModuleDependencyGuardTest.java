package com.shangzhen.workbench;

import org.junit.jupiter.api.Test;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.regex.*;
import java.util.stream.*;
import static org.assertj.core.api.Assertions.assertThat;

/** 模块依赖守卫（backend.md §1）：扫描主源码中的跨包引用，禁止违反单向依赖。 */
class ModuleDependencyGuardTest {
    static final String BASE="com.shangzhen.workbench";
    /** 模块 → 允许依赖的其他模块（自身、根包与 legacy 不受限；common 不依赖任何业务模块）。 */
    static final Map<String,Set<String>> ALLOWED=Map.ofEntries(
        Map.entry("common",Set.of()),
        Map.entry("auth",Set.of("common","team")),
        Map.entry("team",Set.of("common","auth")),
        Map.entry("product",Set.of("common","asset","generation")),
        Map.entry("asset",Set.of("common")),
        Map.entry("reference",Set.of("common","asset","generation")),
        Map.entry("generation",Set.of("common","asset")),
        Map.entry("project",Set.of("common","creation","generation","asset")),
        Map.entry("creation",Set.of("common","product","reference","asset","generation","project","team")),
        Map.entry("ads",Set.of("common","asset","generation")),
        Map.entry("knowledge",Set.of("common")));
    static final Pattern REF=Pattern.compile("com\\.shangzhen\\.workbench\\.([a-z]+)\\.");

    @Test void modulesOnlyDependOnAllowedModules() throws IOException {
        Path root=Path.of("src/main/java/com/shangzhen/workbench");
        List<String> violations=new ArrayList<>();
        try(Stream<Path> files=Files.walk(root)){
            for(Path f:files.filter(p->p.toString().endsWith(".java")).toList()){
                Path rel=root.relativize(f);
                String module=rel.getNameCount()>1?rel.getName(0).toString():null;
                if(module==null||!ALLOWED.containsKey(module)) continue;
                Matcher m=REF.matcher(Files.readString(f));
                while(m.find()){
                    String dep=m.group(1);
                    if(dep.equals(module)||!ALLOWED.containsKey(dep)) continue;
                    if(!ALLOWED.get(module).contains(dep)) violations.add(rel+" -> "+dep);
                }
            }
        }
        assertThat(violations).as("违反模块依赖规则").isEmpty();
    }
    @Test void commonDoesNotDependOnBusinessModulesOrRootBeyondStore() throws IOException {
        Path common=Path.of("src/main/java/com/shangzhen/workbench/common");
        List<String> bad=new ArrayList<>();
        try(Stream<Path> files=Files.walk(common)){
            for(Path f:files.filter(p->p.toString().endsWith(".java")).toList())
                for(String line:Files.readAllLines(f))
                    if(line.startsWith("import "+BASE+".")&&!line.startsWith("import "+BASE+".common.")&&!line.equals("import "+BASE+".Store;")) bad.add(f.getFileName()+": "+line);
        }
        assertThat(bad).isEmpty();
    }
}
